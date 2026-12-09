namespace Umbraco.Community.WebMCP;

/// <summary>
/// Options for Umbraco.Community.WebMCP, bound from the <c>Umbraco:Community:WebMCP</c> configuration section.
/// </summary>
/// <remarks>
/// Each surface the tools are reachable through has its own setting, so enabling one never enables another. A surface
/// left unset follows <see cref="Enabled"/>, and that defaults to the Development environment only.
/// </remarks>
public class WebMcpOptions
{
    /// <summary>
    /// The configuration section the options are bound from.
    /// </summary>
    public const string SectionName = "Umbraco:Community:WebMCP";

    /// <summary>
    /// The default for every surface. When unset, the surfaces are only enabled in the Development environment.
    /// </summary>
    public bool? Enabled { get; set; }

    /// <summary>
    /// Whether the tools are registered with WebMCP (<c>document.modelContext</c>) for in-browser agents. When unset,
    /// follows <see cref="Enabled"/>.
    /// </summary>
    public bool? ModelContext { get; set; }

    /// <summary>
    /// Whether tools registered with WebMCP carry its <c>debugging</c> annotation, which tells general-purpose agents
    /// (such as Gemini in Chrome) to leave them out and keeps them for developer tooling. Defaults to <c>true</c>. Set it
    /// to <c>false</c> to offer the tools to general-purpose agents. A tool's own annotation overrides it.
    /// </summary>
    public bool DebuggingAnnotation { get; set; } = true;
}
