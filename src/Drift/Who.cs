using Base.Web.Auth;
using Drift.GameAccounts;

namespace Drift;

/// <summary>Who owns the rows an endpoint reads and writes: a games account (behind the games door) or a hub person (behind the base's guard).</summary>
public static class Who
{
    public static Guid Owner(this HttpContext ctx) => ctx.IsGameAccount() ? ctx.GameAccount().Id : ctx.Person().UserId;

    /// <summary>The account's own name (a games account's or a hub person's). It is private: only its owner and the administrator see it; the others see <c>GarageStore.DisplayName</c>.</summary>
    public static string? AccountName(this HttpContext ctx) => ctx.IsGameAccount() ? ctx.GameAccount().Name : ctx.Person().UserName;
}
