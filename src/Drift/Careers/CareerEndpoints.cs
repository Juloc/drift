using Base.Core;
using Base.Web;
using Drift.GameAccounts;

namespace Drift.Careers;

public sealed record CareerCarRequest(string? Car);
public sealed record CareerPartRequest(string? Car, string? Slot, string? Part);
public sealed record CareerSlotRequest(string? Car, string? Slot);

/// <summary>
/// The career of the Sakura game, for a hub person (<c>/api</c>, the base's guard: SEC-03, SEC-04) and a games account (<c>/api/games</c>, its door, which asks
/// for the same header and origin). The owner comes from the session, never from the request; input goes through a <see cref="Validator"/> and is then only ever
/// a name the catalogue is asked for: a request has no field for a price or an amount, and one that sends such a field is answered as if it had not.
/// Every answer that worked is the whole career as it stands now. Guests of a link and visitors without an account can only read, behind their own doors,
/// and get the starter state: nothing is stored for them and they have no way to buy.
/// Failures are stable codes with a German and an English text (I18N-02): <c>car_unknown</c>, <c>car_owned</c>, <c>car_not_owned</c>, <c>part_unknown</c>,
/// <c>part_needs</c>, <c>credits_short</c>, <c>start_car</c>, <c>start_chosen</c>.
/// </summary>
internal static class CareerEndpoints
{
    /// <summary>Changes a minute per person: a workshop visit is a few clicks, sixty is only a script.</summary>
    const int ChangesPerMinute = 60;
    public const string Path = "/sakura/career", GuestPath = "/api/guest" + Path, OpenPath = "/api/open" + Path;
    public static readonly string[] Codes = ["car_unknown", "car_owned", "car_not_owned", "part_unknown", "part_needs", "credits_short", "start_car", "start_chosen"];

    /// <summary>The career as the page gets it: the level is read from the experience, the rating and the class of every car from its fitted parts.</summary>
    static object Body(CareerCatalogue catalogue, CareerState s)
    {
        var level = catalogue.LevelOf(s.Xp);
        return new
        {
            kept = s.Kept, credits = s.Credits, xp = s.Xp, level, next = catalogue.NextXp(level), car = s.Car, choose = s.Choose,
            cars = s.Cars.Select(c => { var rating = catalogue.Rating(c.Key, c.Parts) ?? 0; return new { key = c.Key, parts = c.Parts, owned = c.Owned, rating, @class = catalogue.ClassOf(rating) }; }),
        };
    }

    public static void MapCareer(this IEndpointRouteBuilder app)
    {
        // read only, the same for every guest and visitor: the starter state. No statement runs, nothing is kept.
        foreach (var path in new[] { GuestPath, OpenPath })
            app.MapGet(path, (Career career) => Results.Ok(Body(career.Catalogue, career.Starter(kept: false))));

        foreach (var prefix in new[] { "/api", GameAccountEndpoints.Prefix })
        {
            app.MapGet(prefix + Path, async (HttpContext ctx, Career career) => Results.Ok(Body(career.Catalogue, await career.ReadAsync(ctx.Owner(), ctx.RequestAborted))));

            // One shape for the four changes: the limit, the names through the validator, the change, and the career after it.
            static IResult? Refused(HttpContext ctx, RateLimit limit, Validator v) =>
                !limit.Allow("career", ctx.Owner().ToString("N"), ChangesPerMinute, out var wait) ? Error.TooMany(wait).ToHttp() : v.Error?.ToHttp();
            static async Task<IResult> Answer(HttpContext ctx, Career career, Error? failed) =>
                failed is not null ? failed.ToHttp() : Results.Ok(Body(career.Catalogue, await career.ReadAsync(ctx.Owner(), ctx.RequestAborted)));
            static string Name(Validator v, string field, string? value)
            {
                var text = v.Text(field, value, 32);
                if (v.Ok && !CareerCatalogue.ValidKey(text)) v.Fail(field, Validator.NotValid);
                return text;
            }

            app.MapPost(prefix + Path + "/cars", async (CareerCarRequest body, HttpContext ctx, Career career, RateLimit limit) =>
            {
                var v = new Validator(); var car = Name(v, "car", body.Car);
                return Refused(ctx, limit, v) ?? await Answer(ctx, career, await career.BuyCarAsync(ctx.Owner(), car, ctx.RequestAborted));
            });

            app.MapPost(prefix + Path + "/start", async (CareerCarRequest body, HttpContext ctx, Career career, RateLimit limit) =>
            {
                var v = new Validator(); var car = Name(v, "car", body.Car);
                return Refused(ctx, limit, v) ?? await Answer(ctx, career, await career.ChooseStartAsync(ctx.Owner(), car, ctx.RequestAborted));
            });

            app.MapPost(prefix + Path + "/car", async (CareerCarRequest body, HttpContext ctx, Career career, RateLimit limit) =>
            {
                var v = new Validator(); var car = Name(v, "car", body.Car);
                return Refused(ctx, limit, v) ?? await Answer(ctx, career, await career.SelectCarAsync(ctx.Owner(), car, ctx.RequestAborted));
            });

            app.MapPost(prefix + Path + "/parts", async (CareerPartRequest body, HttpContext ctx, Career career, RateLimit limit) =>
            {
                var v = new Validator(); var car = Name(v, "car", body.Car); var slot = Name(v, "slot", body.Slot); var part = Name(v, "part", body.Part);
                return Refused(ctx, limit, v) ?? await Answer(ctx, career, await career.FitPartAsync(ctx.Owner(), car, slot, part, ctx.RequestAborted));
            });

            app.MapPost(prefix + Path + "/parts/remove", async (CareerSlotRequest body, HttpContext ctx, Career career, RateLimit limit) =>
            {
                var v = new Validator(); var car = Name(v, "car", body.Car); var slot = Name(v, "slot", body.Slot);
                return Refused(ctx, limit, v) ?? await Answer(ctx, career, await career.RemovePartAsync(ctx.Owner(), car, slot, ctx.RequestAborted));
            });
        }
    }
}
