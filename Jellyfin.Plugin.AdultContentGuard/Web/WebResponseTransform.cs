using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.AdultContentGuard.Web;

/// <summary>Pure, narrowly scoped transformation of the two Jellyfin Web bootstrap documents.</summary>
public static class WebResponseTransform
{
    public const string Key = "AdultContentGuardWebPlugin";
    public const string Begin = "<!-- AdultContentGuard:begin -->";
    public const string End = "<!-- AdultContentGuard:end -->";
    public const string ClientRoute = "../AdultContentGuard/ClientScript";
    public static readonly string Version = typeof(WebResponseTransform).Assembly.GetName().Version!.ToString(3);
    public static readonly string Block = $"{Begin}\n<script src=\"{ClientRoute}?v={Version}\"></script>\n{End}";
    public const int MaxBytes = 2 * 1024 * 1024;

    private static readonly Regex Marked = new(Regex.Escape(Begin) + ".*?" + Regex.Escape(End),
        RegexOptions.Singleline, TimeSpan.FromMilliseconds(250));
    // Recognize only our documented relative bootstrap locations, never an arbitrary custom script.
    private static readonly Regex OwnedTag = new(
        @"<script\s+src\s*=\s*(?:""(?:\./)?adult-content-guard\.js(?:\?v=[0-9.]+)?""|'(?:\./)?adult-content-guard\.js(?:\?v=[0-9.]+)?'|""\.\./AdultContentGuard/ClientScript(?:\?v=[0-9.]+)?""|'\.\./AdultContentGuard/ClientScript(?:\?v=[0-9.]+)?')\s*>\s*</script\s*>",
        RegexOptions.IgnoreCase, TimeSpan.FromMilliseconds(250));
    private static readonly Regex Head = new(@"<head(?:\s[^>]*)?>", RegexOptions.IgnoreCase, TimeSpan.FromMilliseconds(250));

    /// <summary>Remove recognized legacy references and optionally insert exactly one current bootstrap.</summary>
    public static string Html(string source, bool inject)
    {
        var cleaned = Marked.Replace(source, m =>
        {
            var inner = m.Value[Begin.Length..^End.Length];
            if (string.IsNullOrWhiteSpace(inner) || !string.IsNullOrWhiteSpace(OwnedTag.Replace(inner, "")))
                throw new InvalidDataException("Unrecognized content inside an Adult Content Guard marker. Manual inspection required.");
            return "";
        });
        if (cleaned.Contains(Begin, StringComparison.Ordinal) || cleaned.Contains(End, StringComparison.Ordinal))
            throw new InvalidDataException("Incomplete or nested Adult Content Guard markers. Manual inspection required.");
        cleaned = OwnedTag.Replace(cleaned, "");
        // Fail safely if a nonstandard reference remains: never silently remove someone else's markup.
        if (cleaned.Contains("adult-content-guard.js", StringComparison.OrdinalIgnoreCase) ||
            cleaned.Contains("AdultContentGuard/ClientScript", StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Unrecognized Adult Content Guard script inclusion. Manual inspection required.");
        var head = Head.Match(cleaned);
        if (!head.Success) throw new InvalidDataException("Web index is missing a head element.");
        return inject ? cleaned.Insert(head.Index + head.Length, "\n" + Block + "\n") : cleaned;
    }

    private static bool IsKey(JsonNode? entry) => entry is JsonValue value &&
        value.TryGetValue<string>(out var text) && text == Key;

    /// <summary>Preserve all unrelated configuration and plugin entries.</summary>
    public static string Config(string source, bool inject)
    {
        var cfg = JsonNode.Parse(source) as JsonObject;
        if (cfg?["plugins"] is not JsonArray plugins)
            throw new InvalidDataException("Web config.json must contain an existing plugins array.");
        var count = plugins.Count(IsKey);
        if (count == (inject ? 1 : 0)) return source;
        for (var i = plugins.Count - 1; i >= 0; i--)
            if (IsKey(plugins[i])) plugins.RemoveAt(i);
        if (inject) plugins.Add(Key);
        return cfg.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n";
    }

    public static string Decode(byte[] bytes)
    {
        if (bytes.Length > MaxBytes) throw new InvalidDataException("Web bootstrap document exceeds the supported size.");
        return new UTF8Encoding(false, true).GetString(bytes).TrimStart('\uFEFF');
    }

    public static byte[] Encode(string text, byte[] original)
    {
        var utf8 = new UTF8Encoding(original.AsSpan().StartsWith(Encoding.UTF8.GetPreamble()));
        return [..utf8.GetPreamble(), ..utf8.GetBytes(text)];
    }
}
