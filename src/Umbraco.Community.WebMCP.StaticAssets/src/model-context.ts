import { navigate, waitForQuiet } from './utils.ts';

export interface UmbWebMcpToolAnnotations {
	readOnlyHint?: boolean;
	consequentialHint?: boolean;
	untrustedContentHint?: boolean;
	debugging?: boolean;
}

/**
 * What a tool is told about the call it's handling.
 */
export interface UmbWebMcpToolCall {
	/** Aborts when the caller cancels the call. Stop waiting when it does. */
	signal?: AbortSignal;
}

export interface UmbWebMcpTool<TInput = any> {
	name: string;
	title?: string;
	description: string;
	inputSchema?: object;
	/**
	 * A JSON Schema for what `execute` resolves with, when it succeeds. WebMCP gets it with an alternative for the
	 * `{ error }` object a failed call returns, so tool authors describe only the success case.
	 */
	outputSchema?: object;
	annotations?: UmbWebMcpToolAnnotations;
	execute(input: TInput, call?: UmbWebMcpToolCall): Promise<unknown>;
}

/**
 * A tool as the hub hands it to WebMCP, whichever API registers it.
 */
interface UmbWebMcpRegistration {
	name: string;
	title?: string;
	description: string;
	inputSchema?: object;
	outputSchema?: object;
	annotations?: WebMCP.ToolAnnotations;
	execute: WebMCP.ToolExecuteCallback;
}

/**
 * What registers tools with WebMCP in this browser.
 */
interface UmbWebMcpRegistrar {
	registerTool(registration: UmbWebMcpRegistration, options: { signal: AbortSignal }): Promise<void>;
	/** Tells agents to wait for tools that are still being registered (Chrome 160 and later). */
	waitForToolsUntil?(promise: Promise<unknown>): void;
}

/**
 * `window.toolManager`, which the WebMCP draft gave tool registration on 14-12-2026 (webmachinelearning/webmcp#416).
 * No browser has it yet and webmcp-types doesn't declare it, so this follows the draft's IDL. Use webmcp-types'
 * declaration once it has one.
 */
interface UmbToolManager {
	registerTool(
		tool: {
			name: string;
			execute: WebMCP.ToolExecuteCallback;
			naturalLanguageProperties: {
				title?: string;
				description: string;
				inputSchema: object;
				outputSchema: object;
				annotations?: WebMCP.ToolAnnotations;
			};
		},
		options?: { signal?: AbortSignal },
	): Promise<void>;
	waitForToolsUntil?(promise: Promise<unknown>): void;
}

/** `window.toolManager` requires both schemas, so a tool without one gets these: no parameters, and any result. */
const NO_INPUT_SCHEMA = { type: 'object', properties: {} };
const ANY_OUTPUT_SCHEMA = {};

/**
 * WebMCP, where the browser supports it (Chrome's own or a polyfill's): `window.toolManager` where it exists, as the
 * draft now has it, otherwise `document.modelContext`, as Chrome 149 and later have it.
 */
export function getWebMcpRegistrar(): UmbWebMcpRegistrar | undefined {
	const toolManager = (window as { toolManager?: UmbToolManager }).toolManager;
	if (typeof toolManager?.registerTool === 'function') {
		return {
			registerTool: ({ name, execute, title, description, inputSchema, outputSchema, annotations }, options) =>
				toolManager.registerTool(
					{
						name,
						execute,
						naturalLanguageProperties: {
							...(title === undefined ? {} : { title }),
							description,
							inputSchema: inputSchema ?? NO_INPUT_SCHEMA,
							outputSchema: outputSchema ?? ANY_OUTPUT_SCHEMA,
							annotations,
						},
					},
					options,
				),
			waitForToolsUntil:
				typeof toolManager.waitForToolsUntil === 'function'
					? (promise) => toolManager.waitForToolsUntil!(promise)
					: undefined,
		};
	}

	const modelContext = document.modelContext;
	if (!modelContext) return undefined;
	return {
		registerTool: async (registration, options) => modelContext.registerTool(registration, options),
		// webmcp-types declares it on every ModelContext, but Chrome 159 and earlier don't have it
		waitForToolsUntil:
			typeof modelContext.waitForToolsUntil === 'function'
				? (promise) => modelContext.waitForToolsUntil(promise)
				: undefined,
	};
}

/**
 * What a call that failed returns over WebMCP, so the agent sees why.
 */
const ERROR_OUTPUT_SCHEMA = {
	type: 'object',
	properties: { error: { type: 'string' } },
	required: ['error'],
};

/**
 * The output schema WebMCP gets: the tool's own, or the error a failed call returns.
 */
function modelContextOutputSchema(tool: UmbWebMcpTool) {
	return tool.outputSchema ? { anyOf: [tool.outputSchema, ERROR_OUTPUT_SCHEMA] } : undefined;
}

/**
 * Where a registration comes from. Tools registered by a workspace are scoped to `workspace`, so tools that open one
 * can wait for them.
 */
export type UmbWebMcpToolScope = 'workspace';

interface UmbToolEntry {
	tool: UmbWebMcpTool;
	signal: AbortSignal;
	scope?: UmbWebMcpToolScope;
	generation: number;
}

interface UmbModelContextRegistration {
	controller: AbortController;
	schema: string;
}

/**
 * JSON with object keys sorted at every level, so two schemas that differ only in key order compare equal.
 */
function stableStringify(value: unknown): string {
	return JSON.stringify(value, (_key, entry) =>
		entry && typeof entry === 'object' && !Array.isArray(entry)
			? Object.fromEntries(
					Object.keys(entry)
						.sort()
						.map((key) => [key, entry[key]]),
				)
			: entry,
	);
}

/**
 * A tool's input parameters in one short line, such as "entityType, unique, alias, section?": optional ones end in ?.
 * Errors for a missing parameter end with this, because agents guess names.
 */
export function summariseInput(inputSchema?: object) {
	const schema = inputSchema as { properties?: Record<string, unknown>; required?: Array<string> } | undefined;
	const names = Object.keys(schema?.properties ?? {});
	if (!names.length) return undefined;
	return names.map((name) => (schema?.required?.includes(name) ? name : `${name}?`)).join(', ');
}

/**
 * Throws an error that names the expected parameters when `input` lacks a required one, because agents guess names
 * (actionAlias for alias, buttonId for id) and otherwise get an error from deep inside the tool.
 */
export function checkInput(name: string, inputSchema: object | undefined, input: object) {
	const schema = inputSchema as { properties?: Record<string, unknown>; required?: Array<string> } | undefined;
	const missing = (schema?.required ?? []).filter((key) => (input as Record<string, unknown>)[key] === undefined);
	if (!missing.length) return;
	const unknown = Object.keys(input).filter((key) => !(key in (schema?.properties ?? {})));
	throw new Error(
		`${name} needs ${missing.join(', ')}.` +
			(unknown.length ? ` It doesn't take ${unknown.join(', ')}.` : '') +
			` Its parameters are: ${summariseInput(inputSchema)}.`,
	);
}

/**
 * The first sentence of a description, or all of it if it has only one.
 */
export function firstSentence(description: string) {
	return description.match(/^.+?[.!?](?=\s|$)/s)?.[0] ?? description;
}

/**
 * What WebMCP gets as a tool's description: only the first sentence. Clients such as Playwright MCP repeat every tool's
 * description and input schema in each page snapshot as well as in the agent's tool list, so full descriptions cost an
 * agent thousands of tokens a turn. The rest is one call away, through umbraco_get_tool_description.
 */
function modelContextDescription(tool: UmbWebMcpTool) {
	return firstSentence(tool.description);
}

/**
 * What an agent sees of a tool and so what decides whether WebMCP needs the tool registered again.
 */
function schemaOf(tool: UmbWebMcpTool) {
	return stableStringify({
		description: modelContextDescription(tool),
		inputSchema: tool.inputSchema ?? null,
		outputSchema: tool.outputSchema ?? null,
		annotations: tool.annotations ?? null,
	});
}

/**
 * Holds every registered tool and exposes each name once to WebMCP, when its surface is attached and the browser
 * supports it. When two registrations share a name (for example a document open in a modal on top of another
 * document), the newest one handles calls until it is
 * aborted, then the previous one takes over. WebMCP keeps the description and input schema it was registered with, so
 * when the handling registration's schema differs, the name is registered again with the current one.
 */
class UmbWebMcpToolHub {
	#stacks = new Map<string, Array<UmbToolEntry>>();
	#modelContextRegistrations = new Map<string, UmbModelContextRegistration>();
	#listeners = new Set<() => void>();
	#generation = 0;
	#modelContextAttached = false;
	#debugging = true;
	#holding = false;
	#pendingModelContextRegistrations = new Set<Promise<unknown>>();

	/** Increases with every registration, so a caller can tell which registrations came after a point in time. */
	get generation() {
		return this.#generation;
	}

	register(tools: Array<UmbWebMcpTool>, signal: AbortSignal, scope?: UmbWebMcpToolScope) {
		if (signal.aborted || !tools.length) return;
		const generation = ++this.#generation;
		for (const tool of tools) {
			const entry: UmbToolEntry = { tool, signal, scope, generation };
			const stack = this.#stacks.get(tool.name) ?? [];
			stack.push(entry);
			this.#stacks.set(tool.name, stack);
			signal.addEventListener('abort', () => this.#remove(tool.name, entry), { once: true });
			this.#syncWithModelContext(tool);
		}
		this.#notify();
	}

	/**
	 * Calls `listener` whenever tools are registered or removed. Returns a function that unsubscribes.
	 */
	onChange(listener: () => void) {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	}

	/**
	 * The names whose handling registration has the given scope, such as the tools of the open workspace.
	 */
	namesInScope(scope: UmbWebMcpToolScope) {
		return [...this.#stacks.entries()]
			.filter(([, stack]) => stack[stack.length - 1].scope === scope)
			.map(([name]) => name)
			.sort();
	}

	/**
	 * Resolves with true once tools with `scope` have been registered after `sinceGeneration`, or `alreadyDone`
	 * (checked every 100 ms) returns true, and registrations have then been quiet for `quietMs`; or with false after
	 * `maxMs`. Rejects with the signal's reason when `signal` aborts.
	 *
	 * `alreadyDone` covers navigating within an open workspace: the backoffice reuses the workspace for another entity
	 * of the same type, so no new tools are registered.
	 */
	async waitForScope(
		scope: UmbWebMcpToolScope,
		sinceGeneration: number,
		{
			signal,
			maxMs = 10_000,
			quietMs = 250,
			alreadyDone,
		}: {
			signal?: AbortSignal;
			maxMs?: number;
			quietMs?: number;
			alreadyDone?: () => boolean | Promise<boolean>;
		} = {},
	) {
		const registered = () =>
			[...this.#stacks.values()].some((stack) =>
				stack.some((entry) => entry.scope === scope && entry.generation > sinceGeneration),
			);
		if (!registered()) {
			const outcome = await new Promise<'registered' | 'done' | 'timeout'>((resolve, reject) => {
				let finished = false;
				const finish = (result: () => void) => {
					if (finished) return;
					finished = true;
					clearTimeout(timer);
					clearInterval(poll);
					unsubscribe();
					signal?.removeEventListener('abort', onAbort);
					result();
				};
				const onAbort = () => finish(() => reject(signal!.reason));
				const timer = setTimeout(() => finish(() => resolve('timeout')), maxMs);
				const poll = setInterval(async () => {
					if (alreadyDone && (await alreadyDone())) finish(() => resolve('done'));
				}, 100);
				const unsubscribe = this.onChange(() => {
					if (registered()) finish(() => resolve('registered'));
				});
				signal?.addEventListener('abort', onAbort, { once: true });
				if (signal?.aborted) onAbort();
			});
			if (outcome === 'timeout') return false;
		}
		// A workspace registers its own tools, then its toolsets', so wait until they've all arrived. A reused workspace
		// can swap toolsets too, when their conditions depend on the entity (such as the block tools on its type)
		await waitForQuiet((onChange) => this.onChange(onChange), quietMs, maxMs, signal);
		return true;
	}

	list() {
		return [...this.#stacks.keys()].map((name) => this.describe(name));
	}

	/**
	 * The full description of the registration handling `name`: title, description, input and output schemas and
	 * annotations.
	 */
	describe(name: string) {
		const stack = this.#stacks.get(name);
		if (!stack?.length) throw new Error(`No WebMCP tool named "${name}" is registered right now.`);
		const { title, description, inputSchema, outputSchema, annotations } = stack[stack.length - 1].tool;
		return { name, title, description, inputSchema, outputSchema, annotations };
	}

	async call(name: string, input?: object, call: UmbWebMcpToolCall = {}) {
		call.signal?.throwIfAborted();
		const stack = this.#stacks.get(name);
		if (!stack?.length) throw new Error(`No WebMCP tool named "${name}" is registered right now.`);
		const { tool } = stack[stack.length - 1];
		checkInput(name, tool.inputSchema, input ?? {});
		return (await tool.execute(input ?? {}, call)) ?? null;
	}

	#remove(name: string, entry: UmbToolEntry) {
		const stack = this.#stacks.get(name);
		if (!stack) return;
		const remaining = stack.filter((x) => x !== entry);
		if (remaining.length) {
			this.#stacks.set(name, remaining);
			// The registration that takes over may describe the tool differently
			this.#syncWithModelContext(remaining[remaining.length - 1].tool);
		} else {
			this.#stacks.delete(name);
			this.#unregisterFromModelContext(name);
		}
		this.#notify();
	}

	#notify() {
		for (const listener of [...this.#listeners]) listener();
		// Registrations come in bursts, so hold agents from the first one until the burst ends
		if (!this.#holding) this.#holdAgentsUntil(() => this.#waitForQuietRegistrations());
	}

	/**
	 * Tells agents to wait before they read the tool list, until the promise `settled` returns resolves and WebMCP has taken every
	 * registration that is pending by then (`waitForToolsUntil`, Chrome 160 and later). Chrome stops waiting after 10
	 * seconds.
	 */
	#holdAgentsUntil(settled: () => Promise<unknown>) {
		if (!this.#modelContextAttached) return;
		const registrar = getWebMcpRegistrar();
		if (!registrar?.waitForToolsUntil) return;
		this.#holding = true;
		const ready = settled()
			.catch(() => undefined)
			.then(() => Promise.allSettled([...this.#pendingModelContextRegistrations]))
			.finally(() => (this.#holding = false));
		try {
			registrar.waitForToolsUntil(ready);
		} catch (error) {
			console.warn('[WebMCP] Could not ask agents to wait for the tools.', error);
		}
	}

	/**
	 * Holds agents after the backoffice navigates, because the tools change with the section and the open workspace.
	 * For a workspace, waits until it has loaded and registered its tools, as `openPath` does.
	 */
	#holdAgentsAfterNavigation() {
		const since = this.generation;
		const path = location.pathname;
		this.#holdAgentsUntil(() =>
			WORKSPACE_PATH.test(path) ? waitForWorkspaceAt(path, since) : this.#waitForQuietRegistrations(),
		);
	}

	#waitForQuietRegistrations() {
		return waitForQuiet((onChange) => this.onChange(onChange), 250, 5000);
	}

	/**
	 * Starts registering every tool, now and later, with WebMCP (`document.modelContext`), when the browser supports it.
	 * The WebMCP surface calls this only when it is enabled; until then, tools are only reachable through the other
	 * surfaces. Returns a function that unregisters them all again.
	 *
	 * `debugging` is the default for WebMCP's debugging annotation, which tells general-purpose agents to leave a tool
	 * out. A tool's own annotations override it.
	 */
	attachModelContext({ debugging = true }: { debugging?: boolean } = {}) {
		this.#modelContextAttached = true;
		this.#debugging = debugging;
		for (const stack of this.#stacks.values()) this.#syncWithModelContext(stack[stack.length - 1].tool);
		this.#holdAgentsAfterNavigation();
		const navigation = new AbortController();
		const onNavigate = () => this.#holdAgentsAfterNavigation();
		window.addEventListener('changestate', onNavigate, { signal: navigation.signal });
		window.addEventListener('popstate', onNavigate, { signal: navigation.signal });
		return () => {
			navigation.abort();
			this.#modelContextAttached = false;
			for (const name of [...this.#modelContextRegistrations.keys()]) this.#unregisterFromModelContext(name);
		};
	}

	/**
	 * Makes WebMCP describe `tool` (the registration now handling its name): registers it if the name is new, and
	 * registers it again if WebMCP holds a different description, schema or annotations for the name.
	 */
	#syncWithModelContext(tool: UmbWebMcpTool) {
		if (!this.#modelContextAttached) return;
		const schema = schemaOf(tool);
		const current = this.#modelContextRegistrations.get(tool.name);
		if (current?.schema === schema) return;
		if (current) this.#unregisterFromModelContext(tool.name);
		this.#registerWithModelContext(tool, schema);
	}

	async #registerWithModelContext(tool: UmbWebMcpTool, schema: string) {
		const registrar = getWebMcpRegistrar();
		if (!registrar) return;

		const controller = new AbortController();
		this.#modelContextRegistrations.set(tool.name, { controller, schema });
		let registered: Promise<unknown> | undefined;
		try {
			registered = registrar.registerTool(
				{
					name: tool.name,
					title: tool.title,
					description: modelContextDescription(tool),
					inputSchema: tool.inputSchema,
					outputSchema: modelContextOutputSchema(tool),
					annotations: { debugging: this.#debugging, ...tool.annotations },
					// WebMCP serialises what this returns as JSON, so return the value itself, as outputSchema describes it
					execute: async (input, client) => {
						try {
							// Polyfills may call without the options
							return await this.call(tool.name, input, { signal: client?.signal });
						} catch (error) {
							// WebMCP reports a thrown error as a generic UnknownError, so the agent would never see why
							return { error: error instanceof Error ? error.message : String(error) };
						}
					},
				},
				{ signal: controller.signal },
			);
			// Agents held by waitForToolsUntil wait for this, so they see the tool
			this.#pendingModelContextRegistrations.add(registered);
			await registered;
		} catch (error) {
			console.warn(`[WebMCP] Could not register tool "${tool.name}".`, error);
		} finally {
			if (registered) this.#pendingModelContextRegistrations.delete(registered);
		}
	}

	#unregisterFromModelContext(name: string) {
		const registration = this.#modelContextRegistrations.get(name);
		if (!registration) return;
		this.#modelContextRegistrations.delete(name);
		registration.controller.abort();
	}
}

export const umbWebMcpToolHub = new UmbWebMcpToolHub();

/**
 * Registers tools until `signal` aborts.
 */
export function registerTools(tools: Array<UmbWebMcpTool>, signal: AbortSignal, scope?: UmbWebMcpToolScope) {
	umbWebMcpToolHub.register(tools, signal, scope);
}

/**
 * Registers tools only while the backoffice shows the section with this pathname, such as "content", and removes
 * them when the agent moves to another section, so agents aren't sent tools that don't apply where they are. Follows
 * the router's changestate event, which it fires whenever the path changes.
 */
export function registerToolsInSection(sectionPathname: string, tools: Array<UmbWebMcpTool>, signal: AbortSignal) {
	let registration: AbortController | undefined;
	const update = () => {
		const inSection = location.pathname.match(/\/section\/([^/]+)/)?.[1] === sectionPathname;
		if (inSection && !registration && !signal.aborted) {
			registration = new AbortController();
			registerTools(tools, AbortSignal.any([signal, registration.signal]));
		} else if (!inSection && registration) {
			registration.abort();
			registration = undefined;
		}
	};
	window.addEventListener('changestate', update, { signal });
	window.addEventListener('popstate', update, { signal });
	update();
}

const WORKSPACE_PATH = /\/workspace\//;
const EDIT_WORKSPACE_PATH = /\/workspace\/[^/]+\/edit\/([^/?#]+)/;

/**
 * Whether the open workspace already shows the entity with this key and has loaded it, according to
 * umbraco_get_workspace_info.
 */
async function isOpenAndReady(unique: string) {
	if (!umbWebMcpToolHub.namesInScope('workspace').includes('umbraco_get_workspace_info')) return false;
	const info = (await umbWebMcpToolHub.call('umbraco_get_workspace_info').catch(() => null)) as {
		unique?: string | null;
		ready?: boolean;
	} | null;
	return info?.unique === unique && info.ready === true;
}

/**
 * Navigates to a backoffice path. When the path opens a workspace, waits until it has loaded and registered its
 * tools, then returns their names and the workspace info, with its footer actions, so an agent knows what it can call
 * next without listing every tool again.
 */
/**
 * Waits until the workspace at `pathname` has loaded and registered its tools after `since` (a hub generation), or
 * already shows the entity. Resolves with false after 10 seconds.
 */
function waitForWorkspaceAt(pathname: string, since: number, signal?: AbortSignal) {
	const unique = pathname.match(EDIT_WORKSPACE_PATH)?.[1];
	return umbWebMcpToolHub.waitForScope('workspace', since, {
		signal,
		alreadyDone: unique ? () => isOpenAndReady(unique) : undefined,
	});
}

export async function openPath(path: string, signal?: AbortSignal) {
	const since = umbWebMcpToolHub.generation;
	const result = navigate(path);
	if (!WORKSPACE_PATH.test(result.navigatedTo)) return result;
	const workspaceReady = await waitForWorkspaceAt(result.navigatedTo, since, signal);
	const workspaceTools = umbWebMcpToolHub.namesInScope('workspace');
	// The workspace's footer actions come with it, so an agent can save without asking what the buttons are
	const workspace = workspaceTools.includes('umbraco_get_workspace_info')
		? await umbWebMcpToolHub.call('umbraco_get_workspace_info', {}, { signal }).catch(() => undefined)
		: undefined;
	return { ...result, workspaceReady, workspaceTools, ...(workspace ? { workspace } : {}) };
}
