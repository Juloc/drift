using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Primitives;

namespace Drift.GameAccounts;

/// <summary>
/// Sign-up is open only while the privacy and imprint pages (wwwroot/legal/) are the owner's: as long as one of them still contains the marker <c>[[OWNER-TEXT]]</c>
/// (the placeholder we ship), registration answers "not open yet" and the start logs a warning. The texts are the owner's to write, not ours.
/// </summary>
public sealed class LegalPages
{
    public const string Marker = "[[OWNER-TEXT]]";
    public static readonly string[] Files = ["legal/privacy.html", "legal/imprint.html"];
    /// <summary>Tests switch the check off (the shipped placeholders would keep sign-up closed).</summary>
    public static bool Required { get; set; } = true;

    readonly IFileProvider webRoot;
    readonly ILogger<LegalPages> log;
    int known, version;   // known: 0 not read yet, 1 complete, 2 not complete; version counts the changes of the files (a read that a change overtook is not kept)

    public LegalPages(IFileProvider webRoot, ILogger<LegalPages> log)
    {
        this.webRoot = webRoot; this.log = log;
        // the answer is kept until one of the two files changes (every challenge and every sign-up asks)
        foreach (var f in Files) ChangeToken.OnChange(() => webRoot.Watch(f), () => { Interlocked.Increment(ref version); Volatile.Write(ref known, 0); });
    }

    /// <summary>True when sign-up may be open: both pages exist and none carries the placeholder marker.</summary>
    public bool Complete => !Required || Volatile.Read(ref known) switch { 1 => true, 2 => false, _ => Load() };

    bool Load()
    {
        var v = Volatile.Read(ref version);
        var ok = Files.All(f => webRoot.GetFileInfo(f) is { Exists: true } fi && !Read(fi).Contains(Marker, StringComparison.Ordinal));
        if (Volatile.Read(ref version) == v) Volatile.Write(ref known, ok ? 1 : 2);
        return ok;
    }

    static string Read(IFileInfo f) { using var r = new StreamReader(f.CreateReadStream()); return r.ReadToEnd(); }

    public void WarnIfOpen() { if (!Complete) log.LogWarning("Sign-up for games accounts is CLOSED: legal/privacy.html and legal/imprint.html still carry {Marker}. The owner's texts go there.", Marker); }
}
