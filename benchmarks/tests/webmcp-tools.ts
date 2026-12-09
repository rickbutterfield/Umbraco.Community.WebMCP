import { expect, type Page } from '@playwright/test';
import { assertMatchesOutputSchema } from './output-schema';

// Calls the backoffice's tools through WebMCP (document.modelContext): Chrome's own, launched with WebMCP switched on,
// or the W3C polyfill in browsers without it. getTools() returns the registered tools, and executeTool(tool, input)
// runs one and resolves with its result as a string of JSON.
//
// Chrome 160 and the polyfill return Tool objects, which can't be spread, stringified or cloned, so the code below
// reads their properties one by one. Chrome 158 still has `window` where they have `source`, and no outputSchema;
// neither is read here.

export async function webMcpToolNames(page: Page): Promise<Array<string>> {
	return page.evaluate(async () =>
		(await ((document as any).modelContext?.getTools() ?? [])).map((tool: any) => tool.name),
	);
}

/**
 * Calls a tool through WebMCP, waiting until it is registered first, because workspace tools only register once their
 * workspace has loaded. When the tool declares an outputSchema, the result is checked against it.
 */
export async function callTool<T = any>(page: Page, name: string, input: object = {}): Promise<T> {
	await expect.poll(() => webMcpToolNames(page), { message: `Waiting for the ${name} tool` }).toContain(name);
	const { result, outputSchema } = await page.evaluate(
		async ({ name, input }) => {
			const modelContext = (document as any).modelContext;
			const tool = (await modelContext.getTools()).find((x: any) => x.name === name);
			let result: unknown;
			try {
				result = await modelContext.executeTool(tool, input);
			} catch (error) {
				// TODO: remove this fallback once Chrome 160 is Stable (due 05-01-2027). Chrome 154 only accepts the input
				// as a JSON string, and Chrome 155 deprecates that. The polyfill throws a different error for a string.
				if (!String((error as Error)?.message).startsWith('Failed to parse input')) throw error;
				result = await modelContext.executeTool(tool, JSON.stringify(input));
			}
			// Chrome 159 and later: an empty schema is null. Chrome 158 has none, so this is undefined there.
			return { result, outputSchema: tool.outputSchema ?? null };
		},
		{ name, input },
	);

	// WebMCP resolves with a string of JSON; pass anything else through
	const value = typeof result === 'string' ? JSON.parse(result) : result;
	assertMatchesOutputSchema(name, value, typeof outputSchema === 'string' ? JSON.parse(outputSchema) : outputSchema);
	return value;
}
