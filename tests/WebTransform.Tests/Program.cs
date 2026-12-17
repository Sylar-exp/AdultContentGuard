using System.Text;
using System.Text.Json.Nodes;
using Jellyfin.Plugin.AdultContentGuard.Web;
using static Jellyfin.Plugin.AdultContentGuard.Web.WebResponseTransform;

var passed = 0;
void Test(string name, Action action)
{
    action();
    Console.WriteLine("PASS " + name);
    passed++;
}
void Assert(bool value) { if (!value) throw new Exception("Assertion failed"); }
void Reject(Action action)
{
    try { action(); }
    catch (Exception ex) when (ex is InvalidDataException or System.Text.Json.JsonException or DecoderFallbackException)
    { return; }
    throw new Exception("Expected invalid input rejection");
}
const string clean = "<!doctype html><html><head><title>Jellyfin</title><script src=\"other.js\"></script></head><body></body></html>";
const string manual = "<script src=\"adult-content-guard.js?v=1.2.0\"></script>";
const string managed = "<script src=\"../AdultContentGuard/ClientScript?v=1.6.0\"></script>";
string Add(string value) => clean.Replace("<head>", "<head>" + value);

Test("fresh index has one current bootstrap before application scripts", () =>
{
    var result = Html(clean, true);
    Assert(result.Contains(Block) && result.IndexOf(Block, StringComparison.Ordinal) < result.IndexOf("other.js", StringComparison.Ordinal));
    Assert(Html(clean, false) == clean);
});
Test("managed, static and duplicated legacy markers normalized", () =>
{
    var old = Add(Begin + manual + End + Begin + managed + End + manual);
    var result = Html(old, true);
    Assert(result.Split(Begin).Length == 2 && result.Split(ClientRoute).Length == 2);
    Assert(!result.Contains("adult-content-guard.js") && !result.Contains("v=1.6.0"));
    Assert(Html(old, false) == clean);
});
Test("single-quoted older bootstrap recognized", () =>
    Assert(Html(Add("<script src='adult-content-guard.js?v=1.2.0'></script>"), false) == clean));
Test("different script retained", () => Assert(Html(clean, true).Contains("<script src=\"other.js\"></script>")));
Test("unknown marked content is rejected", () => Reject(() => Html(Add(Begin + "<script>custom()</script>" + End), true)));
Test("unmatched marker is rejected", () => Reject(() => Html(Add(Begin + manual), true)));
Test("unrecognized external ACG reference is rejected", () => Reject(() => Html(Add("<script src=\"https://example.invalid/adult-content-guard.js\"></script>"), true)));
Test("missing head rejected", () => Reject(() => Html("<body></body>", true)));
Test("config preserves other plugins and settings", () =>
{
    var source = "{\"plugins\":[\"alpha\",\"AdultContentGuardWebPlugin\",\"beta\",\"AdultContentGuardWebPlugin\"],\"multi\":true}";
    var actual = JsonNode.Parse(Config(source, true))!;
    Assert(actual["plugins"]!.AsArray().Select(n=>n!.GetValue<string>()).SequenceEqual(new[]{"alpha","beta",Key}));
    Assert(actual["multi"]!.GetValue<bool>());
    var removed = JsonNode.Parse(Config(source, false))!;
    Assert(removed["plugins"]!.AsArray().Select(n=>n!.GetValue<string>()).SequenceEqual(new[]{"alpha","beta"}));
});
Test("config with correct entry or nothing to clean remains byte-for-byte", () =>
{
    const string one = "{ \"plugins\" : [ \"AdultContentGuardWebPlugin\" ] }";
    const string none = "{ \"plugins\" : [ \"other\" ] }";
    Assert(Config(one,true)==one && Config(none,false)==none);
});
Test("invalid or missing plugin array rejected", () =>
{
    Reject(()=>Config("{}",true));
    Reject(()=>Config("{\"plugins\":null}",true));
    Reject(()=>Config("not JSON",true));
});
Test("BOM, UTF-8 and maximum size validated", () =>
{
    var bytes = Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes("é")).ToArray();
    Assert(Decode(bytes)=="é");
    Assert(Encode("é",bytes).SequenceEqual(bytes));
    Reject(()=>Decode(new byte[MaxBytes+1]));
    Reject(()=>Decode(new byte[]{0xff,0xff}));
});
Console.WriteLine($"{passed} Web response transformation tests passed.");
