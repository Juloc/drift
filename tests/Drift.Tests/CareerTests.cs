using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using Base.Data;
using Drift.Careers;
using Microsoft.Extensions.DependencyInjection;

namespace Drift.Tests;

/// <summary>
/// The career of the Sakura game (docs/ARCHITECTURE.md section 12): the server keeps credits, level, cars and parts, and it alone decides what a purchase costs
/// and what is earned. The numbers come from the live catalogue (game/data/career.json), so changing a price there does not break a test.
/// </summary>
public class CareerTests
{
    const string Api = "/api/sakura/career", Games = "/api/games/sakura/career";
    static readonly string[] Tables = ["drift_career", "drift_career_car", "drift_career_part", "drift_career_ledger"];

    static async Task<(TestDb db, TestApp app, HttpClient c, string admin)> Start()
    {
        var db = await TestDb.CreateAsync();
        var app = new TestApp(db);
        var c = app.Http();
        return (db, app, c, await app.SignedInAsync(c, "ann"));
    }

    static async Task<(HttpStatusCode Status, string? Code, JsonElement Body)> Send(TestApp app, HttpClient c, HttpMethod method, string url, string? cookie, object? body = null)
    {
        var r = await c.SendAsync(app.Req(method, url, cookie, body));
        var text = await r.Content.ReadAsStringAsync();
        var json = text.Length > 0 && text[0] == '{' ? JsonDocument.Parse(text).RootElement.Clone() : default;
        return (r.StatusCode, json.ValueKind == JsonValueKind.Object && json.TryGetProperty("error", out var e) ? e.GetString() : null, json);
    }

    static async Task<JsonElement> State(TestApp app, HttpClient c, string cookie, string url = Api)
    {
        var r = await Send(app, c, HttpMethod.Get, url, cookie);
        Assert.Equal(HttpStatusCode.OK, r.Status);
        return r.Body;
    }

    static Task<long> Count(TestDb db, string table, string where = "true") => db.Data.ScalarAsync<long>($"select count(*) from {table} where {where}", CancellationToken.None);
    static Task<Guid> Person(TestDb db, string name) => db.Data.ScalarAsync<Guid>("select id from users where name = $1", CancellationToken.None, name);
    static Task<Guid> Account(TestDb db, string name) => db.Data.ScalarAsync<Guid>("select id from games_account where name = $1", CancellationToken.None, name);
    static Task<long> Credits(TestDb db, Guid id) => db.Data.ScalarAsync<long>("select credits from drift_career where user_id = $1", CancellationToken.None, id);
    static JsonElement CarOf(JsonElement state, string key) => state.GetProperty("cars").EnumerateArray().Single(car => car.GetProperty("key").GetString() == key);
    static string[] Sorted(params string[] keys) => [.. keys.Order(StringComparer.Ordinal)];
    static string[] PartsOf(JsonElement state, string key) => Sorted([.. CarOf(state, key).GetProperty("parts").EnumerateObject().Select(p => p.Name + "/" + p.Value.GetString())]);

    /// <summary>
    /// Credits for a test, past every rule of earning (no rate, no cap of the day): the wallet is made as the first kept thing makes it, then the amount is
    /// added with its ledger line, as the server books every change.
    /// </summary>
    static async Task Give(TestDb db, TestApp app, Guid id, long amount)
    {
        var career = app.Services.GetRequiredService<Career>();
        Assert.Null(await career.SelectCarAsync(id, career.Catalogue.StartCar));
        if (amount == 0) return;
        var balance = await db.Data.ScalarAsync<long>("update drift_career set credits = credits + $2 where user_id = $1 returning credits", CancellationToken.None, id, amount);
        await db.Data.ExecAsync("insert into drift_career_ledger (user_id, amount, reason, reference, balance) values ($1, $2, 'gift', $3, $4)", CancellationToken.None, id, (int)amount, Guid.NewGuid().ToString("N"), balance);
    }

    /// <summary>The ledger explains the wallet: the lines add up to the credits, and every line holds the balance after it.</summary>
    static async Task LedgerAddsUp(TestDb db, Guid id)
    {
        Assert.Equal(await Credits(db, id), await db.Data.ScalarAsync<long>("select coalesce(sum(amount), 0)::bigint from drift_career_ledger where user_id = $1", CancellationToken.None, id));
        Assert.True(await db.Data.ScalarAsync<bool>(
            "select coalesce(bool_and(balance = run), true) from (select balance, sum(amount) over (order by id) as run from drift_career_ledger where user_id = $1) lines", CancellationToken.None, id));
    }

    static JsonDocument Vectors() => JsonDocument.Parse(File.ReadAllText(Path.Combine(Repo.Root, "tests", "vectors", "career-class.json")));

    [Fact]
    public void The_rating_and_the_class_of_the_shared_vectors_are_the_pages()
    {
        using var doc = Vectors();
        var catalogue = CareerCatalogue.Parse(doc.RootElement.GetProperty("catalogue").GetRawText());
        var cases = 0; var classes = new HashSet<string?>();
        foreach (var c in doc.RootElement.GetProperty("cases").EnumerateArray())
        {
            cases++;
            var name = c.GetProperty("name").GetString();
            var parts = c.GetProperty("parts").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetString()!);
            var rating = catalogue.Rating(c.GetProperty("car").GetString()!, parts);
            Assert.True(c.GetProperty("rating").ValueKind == JsonValueKind.Null ? rating is null : rating == c.GetProperty("rating").GetInt32(), $"{name}: rating {rating}");
            var cls = rating is { } value ? catalogue.ClassOf(value) : null;
            Assert.Equal(c.GetProperty("class").GetString(), cls);
            classes.Add(cls);
        }
        Assert.True(cases >= 12);
        Assert.Equal(6, classes.Count);   // D, C, B, A, S and a car that is not there
    }

    [Fact]
    public void The_live_catalogue_holds_together_and_a_broken_one_is_refused()
    {
        var catalogue = CareerCatalogue.Parse(File.ReadAllText(Path.Combine(Repo.Root, "game", "data", "career.json")));
        Assert.Contains(catalogue.StartCar, catalogue.Cars.Keys);
        Assert.Equal(new[] { "D", "C", "B", "A", "S" }, catalogue.Classes.Select(c => c.Id).ToArray());
        Assert.Equal(1, catalogue.LevelOf(0));
        Assert.Equal(2, catalogue.LevelOf(catalogue.Levels[1].Xp));
        Assert.Equal(1, catalogue.LevelOf(catalogue.Levels[1].Xp - 1));
        Assert.Equal(catalogue.Levels.Count, catalogue.LevelOf(long.MaxValue));
        Assert.Null(catalogue.NextXp(catalogue.Levels.Count));
        Assert.Equal(catalogue.Levels[1].Xp, catalogue.NextXp(1));
        Assert.All(catalogue.Parts.Values, p => Assert.Contains(p.Slot, catalogue.Slots));

        using var doc = Vectors();
        var good = doc.RootElement.GetProperty("catalogue").GetRawText();
        CareerCatalogue.Parse(good);
        Assert.Throws<InvalidDataException>(() => CareerCatalogue.Parse(good.Replace("\"car\": \"alpha\"", "\"car\": \"omega\"")));                      // a starter car that is no car
        Assert.Throws<InvalidDataException>(() => CareerCatalogue.Parse(good.Replace("[\"small\", \"big\"]", "[\"small\", \"huge\"]")));                 // needs a part that is not there
        Assert.Throws<InvalidDataException>(() => CareerCatalogue.Parse(good.Replace("\"price\": 100", "\"price\": -1")));                                // a price below nothing
        Assert.Throws<InvalidDataException>(() => CareerCatalogue.Parse(good.Replace("{ \"id\": \"C\", \"from\": 400 }", "{ \"id\": \"C\", \"from\": 0 }")));   // classes that do not rise
        Assert.Throws<InvalidDataException>(() => CareerCatalogue.Parse(good.Replace("\"turbo/small\"", "\"Turbo/small\"")));                            // a name that is no key
    }

    [Fact]
    public async Task The_career_needs_a_session_and_a_new_player_sees_the_starter_car_with_nothing_stored()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        foreach (var url in new[] { Api, Games })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync(url)).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, url + "/cars", null, new { car = cat.StartCar })).Status);
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await c.SendAsync(new HttpRequestMessage(HttpMethod.Post, Api + "/cars") { Content = System.Net.Http.Json.JsonContent.Create(new { car = cat.StartCar }), Headers = { { "Cookie", ann } } })).StatusCode);   // not the app's own page

        var s = await State(app, c, ann);
        Assert.True(s.GetProperty("kept").GetBoolean());
        Assert.Equal((long)cat.StartCredits, s.GetProperty("credits").GetInt64());
        Assert.Equal((0L, 1, cat.Levels[1].Xp), (s.GetProperty("xp").GetInt64(), s.GetProperty("level").GetInt32(), s.GetProperty("next").GetInt64()));
        Assert.Equal(cat.StartCar, s.GetProperty("car").GetString());
        var car = Assert.Single(s.GetProperty("cars").EnumerateArray());
        Assert.Equal((cat.StartCar, cat.Cars[cat.StartCar].Base, cat.ClassOf(cat.Cars[cat.StartCar].Base)), (car.GetProperty("key").GetString(), car.GetProperty("rating").GetInt32(), car.GetProperty("class").GetString()));
        Assert.Empty(car.GetProperty("parts").EnumerateObject()); Assert.Empty(car.GetProperty("owned").EnumerateArray());
        foreach (var table in Tables) Assert.Equal(0L, await Count(db, table));   // reading keeps nothing

        // the first kept thing makes the wallet: the starter car, the starting credits and their line
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Api + "/car", ann, new { car = cat.StartCar })).Status);
        var id = await Person(db, "ann");
        Assert.Equal((1L, 1L, cat.StartCredits > 0 ? 1L : 0L), (await Count(db, "drift_career"), await Count(db, "drift_career_car"), await Count(db, "drift_career_ledger")));
        Assert.Equal((long)cat.StartCredits, await Credits(db, id));
        await LedgerAddsUp(db, id);
    }

    [Fact]
    public async Task A_new_player_picks_the_free_first_car_once_and_only_from_the_three()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var career = app.Services.GetRequiredService<Career>(); var cat = career.Catalogue;
        Assert.Equal(new[] { "ae-black", "mx5", "180sx" }, cat.StartCars);
        Assert.Equal(1000, cat.StartCredits);
        var id = await Person(db, "ann");
        Assert.True((await State(app, c, ann)).GetProperty("choose").GetBoolean());
        Assert.Equal((HttpStatusCode.Conflict, "start_car"), await StatusCode(Send(app, c, HttpMethod.Post, Api + "/start", ann, new { car = "nsx" })));
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, Api + "/start", null, new { car = "mx5" })).Status);
        Assert.Equal(0L, await Count(db, "drift_career"));

        // a race paid before the choice does not take it away, and the pay stays
        var earned = await career.EarnAsync(id, Career.ByRaceOnline, "race:first", 1);
        Assert.True((await State(app, c, ann)).GetProperty("choose").GetBoolean());
        var two = await Task.WhenAll(new[] { "mx5", "180sx" }.Select(car => Send(app, c, HttpMethod.Post, Api + "/start", ann, new { car })));
        Assert.Equal("start_chosen", Assert.Single(two, r => r.Status != HttpStatusCode.OK).Code);
        var state = Assert.Single(two, r => r.Status == HttpStatusCode.OK).Body;
        Assert.False(state.GetProperty("choose").GetBoolean());
        Assert.Equal(state.GetProperty("car").GetString(), Assert.Single(state.GetProperty("cars").EnumerateArray()).GetProperty("key").GetString());
        Assert.NotEqual(cat.StartCar, state.GetProperty("car").GetString());
        Assert.Equal(earned.Balance, state.GetProperty("credits").GetInt64());
        await LedgerAddsUp(db, id);

        // a player of before the choice keeps what they own
        var ben = await app.MemberAsync(c, ann, "ben"); var benId = await Person(db, "ben");
        await Give(db, app, benId, 0);
        Assert.False((await State(app, c, ben)).GetProperty("choose").GetBoolean());
        Assert.Equal("start_chosen", (await Send(app, c, HttpMethod.Post, Api + "/start", ben, new { car = "mx5" })).Code);
        Assert.Equal(cat.StartCar, (await State(app, c, ben)).GetProperty("car").GetString());
    }

    [Fact]
    public async Task A_car_the_catalogue_no_longer_has_is_not_shown_and_the_selected_car_falls_back_to_one_the_player_has()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        Assert.False(cat.Cars.ContainsKey("bmw-m3"));   // the packed M3 left the garage (docs/DECISIONS.md)
        var id = await Person(db, "ann");
        await Give(db, app, id, 0);
        // a wallet of before: the car was bought, fitted and selected
        await db.Data.ExecAsync("insert into drift_career_car (user_id, car) values ($1, 'bmw-m3')", CancellationToken.None, id);
        await db.Data.ExecAsync("insert into drift_career_part (user_id, car, slot, part, fitted) values ($1, 'bmw-m3', 'intake', 'filter', true)", CancellationToken.None, id);
        await db.Data.ExecAsync("update drift_career set car = 'bmw-m3' where user_id = $1", CancellationToken.None, id);

        var s = await State(app, c, ann);
        Assert.Equal(cat.StartCar, s.GetProperty("car").GetString());
        Assert.Equal(cat.StartCar, Assert.Single(s.GetProperty("cars").EnumerateArray()).GetProperty("key").GetString());
        Assert.Equal("car_not_owned", (await Send(app, c, HttpMethod.Post, Api + "/car", ann, new { car = "bmw-m3" })).Code);
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Api + "/car", ann, new { car = cat.StartCar })).Status);
        Assert.Equal(cat.StartCar, await db.Data.ScalarAsync<string>("select car from drift_career where user_id = $1", CancellationToken.None, id));
    }

    [Fact]
    public async Task Buying_without_enough_credits_is_refused_and_nothing_changes()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        var id = await Person(db, "ann");
        var (key, car) = cat.Cars.Where(x => x.Key != cat.StartCar).MaxBy(x => x.Value.Price);
        Assert.True(car.Price > cat.StartCredits, "the test needs a car the starting credits do not buy");

        var refused = await Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = key });
        Assert.Equal((HttpStatusCode.Conflict, "credits_short"), (refused.Status, refused.Code));
        Assert.Equal(((long)cat.StartCredits, 1L), (await Credits(db, id), await Count(db, "drift_career_car")));

        // one credit short is short; with that credit the car is bought and the wallet is empty
        await Give(db, app, id, car.Price - cat.StartCredits - 1);
        Assert.Equal("credits_short", (await Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = key })).Code);
        Assert.Equal(1L, await Count(db, "drift_career_car"));
        await Give(db, app, id, 1);
        var bought = await Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = key });
        Assert.Equal(HttpStatusCode.OK, bought.Status);
        Assert.Equal(0L, bought.Body.GetProperty("credits").GetInt64());
        Assert.Equal(new[] { cat.StartCar, key }, bought.Body.GetProperty("cars").EnumerateArray().Select(x => x.GetProperty("key").GetString()!).ToArray());
        Assert.Equal(cat.StartCar, bought.Body.GetProperty("car").GetString());   // buying does not change the selected car

        // a part with an empty wallet: refused, not owned, not fitted
        var part = cat.Parts.Values.First(p => p.NeedsSlot is null && p.Price > 0);
        var short2 = await Send(app, c, HttpMethod.Post, Api + "/parts", ann, new { car = key, slot = part.Slot, part = part.Id });
        Assert.Equal((HttpStatusCode.Conflict, "credits_short"), (short2.Status, short2.Code));
        Assert.Equal(0L, await Count(db, "drift_career_part"));
        Assert.Equal(0L, await Credits(db, id));
        await LedgerAddsUp(db, id);
    }

    [Fact]
    public async Task A_price_or_an_amount_the_page_sends_is_ignored_and_the_catalogues_price_is_paid()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        var id = await Person(db, "ann");
        var (key, car) = cat.Cars.Where(x => x.Key != cat.StartCar).MinBy(x => x.Value.Price);
        var part = cat.Parts.Values.Where(p => p.NeedsSlot is null).MaxBy(p => p.Price)!;
        await Give(db, app, id, car.Price + part.Price);
        var before = await Credits(db, id);

        var bought = await Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = key, price = 1, credits = 9_999_999, amount = 0, cost = -500, owner = Guid.NewGuid() });
        Assert.Equal(HttpStatusCode.OK, bought.Status);
        Assert.Equal(before - car.Price, bought.Body.GetProperty("credits").GetInt64());
        Assert.Equal(before - car.Price, await Credits(db, id));
        Assert.Equal(-car.Price, await db.Data.ScalarAsync<int>("select amount from drift_career_ledger where user_id = $1 and reason = 'car' and reference = $2", CancellationToken.None, id, key));

        var fitted = await Send(app, c, HttpMethod.Post, Api + "/parts", ann, new { car = key, slot = part.Slot, part = part.Id, price = 0, free = true, credits = 9_999_999 });
        Assert.Equal(HttpStatusCode.OK, fitted.Status);
        Assert.Equal(before - car.Price - part.Price, await Credits(db, id));
        Assert.Equal(-part.Price, await db.Data.ScalarAsync<int>("select amount from drift_career_ledger where user_id = $1 and reason = 'part' and reference = $2", CancellationToken.None, id, $"{key}:{part.Slot}/{part.Id}"));
        Assert.Equal(cat.Cars[key].Base + part.Points, CarOf(fitted.Body, key).GetProperty("rating").GetInt32());
        Assert.Equal(cat.ClassOf(cat.Cars[key].Base + part.Points), CarOf(fitted.Body, key).GetProperty("class").GetString());

        // names that are no names are refused before anything is asked; a car or a part the catalogue does not have is unknown
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = "MX 5'; drop table drift_career" })).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { })).Status);
        Assert.Equal((HttpStatusCode.NotFound, "car_unknown"), await StatusCode(Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = "hovercraft" })));
        Assert.Equal((HttpStatusCode.NotFound, "part_unknown"), await StatusCode(Send(app, c, HttpMethod.Post, Api + "/parts", ann, new { car = key, slot = part.Slot, part = "warp-drive" })));
        Assert.Equal((HttpStatusCode.NotFound, "part_unknown"), await StatusCode(Send(app, c, HttpMethod.Post, Api + "/parts/remove", ann, new { car = key, slot = "wings" })));
        Assert.Equal((HttpStatusCode.Conflict, "car_owned"), await StatusCode(Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = key })));
        Assert.Equal((HttpStatusCode.Conflict, "car_owned"), await StatusCode(Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = cat.StartCar })));   // the starter car is owned from the start
        Assert.Equal(before - car.Price - part.Price, await Credits(db, id));
        await LedgerAddsUp(db, id);
    }

    static async Task<(HttpStatusCode, string?)> StatusCode(Task<(HttpStatusCode Status, string? Code, JsonElement Body)> sent) { var r = await sent; return (r.Status, r.Code); }

    [Fact]
    public async Task Two_clicks_at_once_buy_once()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        var id = await Person(db, "ann");

        // a player nothing is kept for yet: six first requests at once make one wallet with one starter car and one starting line
        var first = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => Send(app, c, HttpMethod.Post, Api + "/car", ann, new { car = cat.StartCar })));
        Assert.All(first, r => Assert.Equal(HttpStatusCode.OK, r.Status));
        Assert.Equal((1L, 1L, cat.StartCredits > 0 ? 1L : 0L), (await Count(db, "drift_career"), await Count(db, "drift_career_car"), await Count(db, "drift_career_ledger")));

        var (key, car) = cat.Cars.Where(x => x.Key != cat.StartCar).MinBy(x => x.Value.Price);
        var part = cat.Parts.Values.Where(p => p.NeedsSlot is null).MaxBy(p => p.Price)!;
        await Give(db, app, id, 3 * (car.Price + part.Price));   // enough to pay three times, so only the lock stands between the clicks and a second purchase
        var before = await Credits(db, id);

        var cars = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = key })));
        Assert.Equal(1, cars.Count(r => r.Status == HttpStatusCode.OK));
        Assert.Equal(7, cars.Count(r => r.Status == HttpStatusCode.Conflict && r.Code == "car_owned"));
        Assert.Equal(before - car.Price, await Credits(db, id));
        Assert.Equal((2L, 1L), (await Count(db, "drift_career_car"), await Count(db, "drift_career_ledger", "reason = 'car'")));

        // a part: every click is answered with the part fitted, and it was paid once
        var parts = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Send(app, c, HttpMethod.Post, Api + "/parts", ann, new { car = key, slot = part.Slot, part = part.Id })));
        Assert.All(parts, r => Assert.Equal(HttpStatusCode.OK, r.Status));
        Assert.Equal(before - car.Price - part.Price, await Credits(db, id));
        Assert.Equal((1L, 1L, 1L), (await Count(db, "drift_career_part"), await Count(db, "drift_career_part", "fitted"), await Count(db, "drift_career_ledger", "reason = 'part'")));

        // two different cars at once with credits for the dearer one only: one is bought, the other is short, and the wallet never goes below nothing
        var two = cat.Cars.Where(x => x.Key != cat.StartCar && x.Key != key).OrderBy(x => x.Value.Price).Take(2).ToList();
        await Give(db, app, id, two[1].Value.Price - await Credits(db, id));
        var race = await Task.WhenAll(two.Select(x => Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = x.Key })));
        Assert.Equal(1, race.Count(r => r.Status == HttpStatusCode.OK));
        Assert.Equal(1, race.Count(r => r.Status == HttpStatusCode.Conflict && r.Code == "credits_short"));
        Assert.Equal(two[1].Value.Price - two[race[0].Status == HttpStatusCode.OK ? 0 : 1].Value.Price, await Credits(db, id));
        Assert.Equal(3L, await Count(db, "drift_career_car"));
        await LedgerAddsUp(db, id);
    }

    [Fact]
    public async Task A_part_that_needs_another_is_refused_without_it_and_parts_taken_off_stay_owned()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        var id = await Person(db, "ann");
        var car = cat.StartCar;
        var dep = cat.Parts.Values.First(p => p.NeedsSlot is not null && p.NeedsParts.Count >= 2);   // the boost controller, which needs one of the turbos
        var one = cat.Parts[CareerCatalogue.PartKey(dep.NeedsSlot!, dep.NeedsParts[0])]; var two = cat.Parts[CareerCatalogue.PartKey(dep.NeedsSlot!, dep.NeedsParts[1])];
        await Give(db, app, id, dep.Price + one.Price + two.Price);
        var start = await Credits(db, id);
        object Fit(CataloguePart p) => new { car, slot = p.Slot, part = p.Id };
        string Key(CataloguePart p) => CareerCatalogue.PartKey(p.Slot, p.Id);

        var refused = await Send(app, c, HttpMethod.Post, Api + "/parts", ann, Fit(dep));
        Assert.Equal((HttpStatusCode.Conflict, "part_needs"), (refused.Status, refused.Code));
        Assert.Equal((0L, start), (await Count(db, "drift_career_part"), await Credits(db, id)));   // not bought either

        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Api + "/parts", ann, Fit(one))).Status);
        var both = await Send(app, c, HttpMethod.Post, Api + "/parts", ann, Fit(dep));
        Assert.Equal(HttpStatusCode.OK, both.Status);
        Assert.Equal(Sorted(Key(dep), Key(one)), PartsOf(both.Body, car));
        Assert.Equal(cat.Cars[car].Base + one.Points + dep.Points, CarOf(both.Body, car).GetProperty("rating").GetInt32());
        Assert.Equal(start - one.Price - dep.Price, both.Body.GetProperty("credits").GetInt64());

        // the other part it can stand beside takes the slot: the first comes off and stays owned, the part that needs one of them stays on
        var swapped = await Send(app, c, HttpMethod.Post, Api + "/parts", ann, Fit(two));
        Assert.Equal(Sorted(Key(dep), Key(two)), PartsOf(swapped.Body, car));
        Assert.Equal(Sorted(Key(dep), Key(one), Key(two)), Sorted([.. CarOf(swapped.Body, car).GetProperty("owned").EnumerateArray().Select(p => p.GetString()!)]));
        var paid = start - one.Price - dep.Price - two.Price;
        Assert.Equal(paid, swapped.Body.GetProperty("credits").GetInt64());

        // taking off the needed part takes the part that needs it off too; all three stay owned and nothing is paid back or again
        var off = await Send(app, c, HttpMethod.Post, Api + "/parts/remove", ann, new { car, slot = two.Slot });
        Assert.Equal(HttpStatusCode.OK, off.Status);
        Assert.Empty(PartsOf(off.Body, car));
        Assert.Equal(3, CarOf(off.Body, car).GetProperty("owned").GetArrayLength());
        Assert.Equal(cat.Cars[car].Base, CarOf(off.Body, car).GetProperty("rating").GetInt32());
        Assert.Equal("part_needs", (await Send(app, c, HttpMethod.Post, Api + "/parts", ann, Fit(dep))).Code);   // owned, and still not without its partner
        var again = await Send(app, c, HttpMethod.Post, Api + "/parts", ann, Fit(one));
        Assert.Equal(new[] { Key(one) }, PartsOf(again.Body, car));
        Assert.Equal(Sorted(Key(dep), Key(one)), PartsOf((await Send(app, c, HttpMethod.Post, Api + "/parts", ann, Fit(dep))).Body, car));
        var stock = await Send(app, c, HttpMethod.Post, Api + "/parts", ann, new { car, slot = one.Slot, part = "stock" });   // the stock part named: the same as taking the part off
        Assert.Equal(HttpStatusCode.OK, stock.Status);
        Assert.Empty(PartsOf(stock.Body, car));
        Assert.Equal(paid, await Credits(db, id));
        Assert.Equal((3L, 0L, 3L), (await Count(db, "drift_career_part"), await Count(db, "drift_career_part", "fitted"), await Count(db, "drift_career_ledger", "reason = 'part'")));
        await LedgerAddsUp(db, id);
    }

    [Fact]
    public async Task Another_persons_car_cannot_be_changed()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        var ben = await app.MemberAsync(c, ann, "ben");
        var cleo = await PassRoomTests.GameAccount(app, c, "Cleo");
        var (annId, benId, cleoId) = (await Person(db, "ann"), await Person(db, "ben"), await Account(db, "Cleo"));
        var (key, car) = cat.Cars.Where(x => x.Key != cat.StartCar).MinBy(x => x.Value.Price);
        var part = cat.Parts.Values.Where(p => p.NeedsSlot is null).MinBy(p => p.Price)!;
        await Give(db, app, annId, car.Price + part.Price);
        await Give(db, app, benId, 2 * part.Price); await Give(db, app, cleoId, 2 * part.Price);
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Api + "/cars", ann, new { car = key })).Status);
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Api + "/parts", ann, new { car = key, slot = part.Slot, part = part.Id })).Status);
        var annBefore = (await State(app, c, ann)).GetRawText();

        // a car only Ann owns: for Ben and for Cleo (the games door) it is not theirs, whatever they try, and they pay nothing
        foreach (var (cookie, url, who) in new[] { (ben, Api, benId), (cleo, Games, cleoId) })
        {
            var credits = await Credits(db, who);
            Assert.Equal((HttpStatusCode.NotFound, "car_not_owned"), await StatusCode(Send(app, c, HttpMethod.Post, url + "/parts", cookie, new { car = key, slot = part.Slot, part = part.Id })));
            Assert.Equal((HttpStatusCode.NotFound, "car_not_owned"), await StatusCode(Send(app, c, HttpMethod.Post, url + "/parts/remove", cookie, new { car = key, slot = part.Slot })));
            Assert.Equal((HttpStatusCode.NotFound, "car_not_owned"), await StatusCode(Send(app, c, HttpMethod.Post, url + "/car", cookie, new { car = key })));
            Assert.Equal(credits, await Credits(db, who));
            Assert.Equal(new[] { cat.StartCar }, (await State(app, c, cookie, url)).GetProperty("cars").EnumerateArray().Select(x => x.GetProperty("key").GetString()!).ToArray());
        }
        Assert.Equal(annBefore, (await State(app, c, ann)).GetRawText());

        // the car all three own under one name, the starter car: each change is its owner's alone
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Api + "/parts", ben, new { car = cat.StartCar, slot = part.Slot, part = part.Id })).Status);
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Games + "/parts", cleo, new { car = cat.StartCar, slot = part.Slot, part = part.Id })).Status);
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, Games + "/parts/remove", cleo, new { car = cat.StartCar, slot = part.Slot })).Status);
        Assert.Equal(annBefore, (await State(app, c, ann)).GetRawText());
        Assert.Empty(PartsOf(await State(app, c, ann), cat.StartCar));
        Assert.Single(PartsOf(await State(app, c, ben), cat.StartCar));
        Assert.Empty(PartsOf(await State(app, c, cleo, Games), cat.StartCar));
        Assert.Equal(1, CarOf(await State(app, c, cleo, Games), cat.StartCar).GetProperty("owned").GetArrayLength());
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Get, Api, cleo)).Status);   // a games account's cookie is nobody at the hub's door
        foreach (var who in new[] { annId, benId, cleoId }) await LedgerAddsUp(db, who);
    }

    [Fact]
    public async Task A_guest_and_a_visitor_get_the_starter_state_and_nothing_is_stored()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var cat = app.Services.GetRequiredService<Career>().Catalogue;
        var guest = await TestApp.GuestCookieAsync(await app.JoinAsync(c, await app.GuestLinkAsync(c, ann), "Mia"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.GetAsync("/api/guest/sakura/career")).StatusCode);   // the guest door without a guest

        foreach (var (url, cookie) in new[] { ("/api/guest/sakura/career", guest), ("/api/open/sakura/career", (string?)null) })
        {
            var r = await Send(app, c, HttpMethod.Get, url, cookie);
            Assert.Equal(HttpStatusCode.OK, r.Status);
            Assert.False(r.Body.GetProperty("kept").GetBoolean());
            Assert.Equal((0L, 0L, 1), (r.Body.GetProperty("credits").GetInt64(), r.Body.GetProperty("xp").GetInt64(), r.Body.GetProperty("level").GetInt32()));
            Assert.Equal(cat.StartCar, r.Body.GetProperty("car").GetString());
            var car = Assert.Single(r.Body.GetProperty("cars").EnumerateArray());
            Assert.Equal(cat.StartCar, car.GetProperty("key").GetString());
            Assert.Empty(car.GetProperty("parts").EnumerateObject());
            // no way to buy behind these doors, and a guest is nobody at the doors that have one
            foreach (var path in new[] { "/cars", "/car", "/parts", "/parts/remove" })
            {
                var tried = await Send(app, c, HttpMethod.Post, url + path, cookie, new { car = cat.StartCar, slot = cat.Slots.First(), part = "stock" });
                Assert.True(tried.Status is HttpStatusCode.NotFound or HttpStatusCode.MethodNotAllowed, $"{url}{path}: {tried.Status}");
                Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, Api + path, cookie, new { car = cat.StartCar, slot = cat.Slots.First(), part = "stock" })).Status);
                Assert.Equal(HttpStatusCode.Unauthorized, (await Send(app, c, HttpMethod.Post, Games + path, cookie, new { car = cat.StartCar, slot = cat.Slots.First(), part = "stock" })).Status);
            }
        }
        foreach (var table in Tables) Assert.Equal(0L, await Count(db, table));
    }

    [Fact]
    public async Task A_result_the_page_reports_never_earns_and_a_race_the_server_judged_pays_once()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var career = app.Services.GetRequiredService<Career>(); var cat = career.Catalogue;
        var id = await Person(db, "ann");
        var report = new { map = "sakura", laps = 3, ms = 201_500, score = 4_000_000, car = 2, credits = 99_999, earned = 99_999, place = 1 };

        // the page reports a race with a big score: it is stored unchecked and earns nothing, nothing of the career is even made
        var sent = await Send(app, c, HttpMethod.Post, "/api/sakura/result", ann, report);
        Assert.Equal(HttpStatusCode.OK, sent.Status);
        Assert.False(sent.Body.GetProperty("result").GetProperty("checked").GetBoolean());
        foreach (var table in Tables) Assert.Equal(0L, await Count(db, table));
        Assert.Equal((long)cat.StartCredits, (await State(app, c, ann)).GetProperty("credits").GetInt64());

        // also when the person's row is one the server checked (a judged race before): the page's post is still the page's number
        await db.Data.ExecAsync("update drift_pass_result set checked = true where user_id = $1", CancellationToken.None, id);
        Assert.Equal(HttpStatusCode.OK, (await Send(app, c, HttpMethod.Post, "/api/sakura/result", ann, report)).Status);
        foreach (var table in Tables) Assert.Equal(0L, await Count(db, table));

        // a race the server judged: its drift points and the place pay by the catalogue's rates, once per race
        var points = 120_000;
        var earned = await career.EarnRaceAsync(id, "7f3a", points, 2, online: true);
        Assert.Equal(points * cat.DriftPer1000 / 1000 + cat.RaceOnline[1], earned.Credits);
        Assert.True(earned.Credits > cat.RaceOnline[1]);
        Assert.Equal((long)cat.StartCredits + earned.Credits + earned.Rewards, await Credits(db, id));
        Assert.Equal(earned.Balance, await Credits(db, id));
        Assert.Equal((1L, 1L), (await Count(db, "drift_career_ledger", "reason = 'drift' and reference = 'race:7f3a'"), await Count(db, "drift_career_ledger", "reason = 'race_online' and reference = 'race:7f3a'")));
        var again = await career.EarnRaceAsync(id, "7f3a", points * 10, 1, online: true);   // the same race again, with better numbers
        Assert.Equal((0, 0, earned.Balance), (again.Credits, again.Rewards, again.Balance));
        var next = await career.EarnRaceAsync(id, "8e4b", points, 1, online: false);          // the next race, against bots
        Assert.Equal(points * cat.DriftPer1000 / 1000 + cat.RaceBots[0], next.Credits);
        Assert.Equal((2L, 1L, 1L), (await Count(db, "drift_career_ledger", "reason = 'drift'"), await Count(db, "drift_career_ledger", "reason = 'race_online'"), await Count(db, "drift_career_ledger", "reason = 'race_bots'")));
        await LedgerAddsUp(db, id);
    }

    [Fact]
    public async Task Earning_follows_the_catalogue_once_per_event_and_the_ledger_adds_up_to_the_balance()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var career = app.Services.GetRequiredService<Career>(); var cat = career.Catalogue;
        var id = await Person(db, "ann");
        var expected = 0L;
        async Task Pays(long credits, string reason, string reference, long amount)
        {
            var e = await career.EarnAsync(id, reason, reference, amount);
            Assert.True(credits == e.Credits, $"{reason} {reference} {amount}: {e.Credits} instead of {credits}");
            expected += e.Credits + e.Rewards;
            Assert.Equal(cat.StartCredits + expected, e.Balance);
        }

        await Pays(123_456L * cat.DriftPer1000 / 1000, Career.ByDrift, "run-1", 123_456);
        await Pays(0, Career.ByDrift, "run-1", 999_999);                                       // the same event again
        await Pays(0, Career.ByDrift, "run-2", 0);
        await Pays(0, Career.ByDrift, "run-3", -5_000);
        await Pays(9_999L * cat.DriftPer1000 / 1000, Career.ByDrift, "run-4", 9_999);          // parts of a credit are dropped
        await Pays(50_000L * cat.TandemPer1000 / 1000, Career.ByTandem, "run-1", 50_000);     // another reason is another event
        await Pays(cat.RaceBots[0], Career.ByRaceBots, "race-1", 1);
        await Pays(cat.RaceBots[^1], Career.ByRaceBots, "race-2", cat.RaceBots.Count);
        await Pays(0, Career.ByRaceBots, "race-3", cat.RaceBots.Count + 1);                    // a place the catalogue does not pay
        await Pays(0, Career.ByRaceBots, "race-4", 0);
        await Pays(cat.RaceOnline[0], Career.ByRaceOnline, "race-1", 1);
        var (exercise, pay) = cat.Practice.First();
        await Pays(pay, Career.ByPractice, exercise, 1);
        await Pays(0, Career.ByPractice, exercise, 1);                                         // an exercise pays once ever
        await Pays(0, Career.ByPractice, "no-such-exercise", 1);
        var daily = cat.Daily[0]; var weekly = cat.Weekly[0];
        await Pays(0, Career.ByDaily, daily.Id, daily.Goal - 1);                               // not reached yet
        await Pays(daily.Credits, Career.ByDaily, daily.Id, daily.Goal);
        await Pays(0, Career.ByDaily, daily.Id, daily.Goal * 2);                               // once a day
        await Pays(0, Career.ByDaily, "no-such-task", long.MaxValue);
        await Pays(weekly.Credits, Career.ByWeekly, weekly.Id, weekly.Goal);
        await Pays(0, Career.ByWeekly, weekly.Id, weekly.Goal);
        await Pays(0, "gift", "free-credits", 1_000_000);                                      // a reason that is none
        await Pays(0, Career.ForLevel, "99", 1_000_000);
        await Assert.ThrowsAsync<ArgumentException>(() => career.EarnAsync(id, Career.ByDrift, "", 1000));

        // the task's line carries its day (and week): yesterday's line does not stop today's pay
        Assert.Equal(1L, await Count(db, "drift_career_ledger", $"reason = 'daily' and reference ~ '^{daily.Id}:\\d{{4}}-\\d\\d-\\d\\d$'"));
        Assert.Equal(1L, await Count(db, "drift_career_ledger", $"reason = 'weekly' and reference ~ '^{weekly.Id}:\\d{{4}}-W\\d\\d$'"));
        await db.Data.ExecAsync("update drift_career_ledger set reference = $2 where user_id = $1 and reason = 'daily'", CancellationToken.None, id, daily.Id + ":2000-01-01");
        await Pays(daily.Credits, Career.ByDaily, daily.Id, daily.Goal);

        // experience follows what was earned by playing; the level and each level's reward follow the experience
        var s = await State(app, c, ann);
        var earnedByPlay = await db.Data.ScalarAsync<long>("select sum(amount)::bigint from drift_career_ledger where user_id = $1 and reason not in ('start', 'level')", CancellationToken.None, id);
        Assert.Equal(earnedByPlay * cat.XpPerCredit, s.GetProperty("xp").GetInt64());
        var level = cat.LevelOf(earnedByPlay * cat.XpPerCredit);
        Assert.True(level >= 2, "the test needs earnings that reach level 2");
        Assert.Equal(level, s.GetProperty("level").GetInt32());
        Assert.Equal(cat.Levels.Where(l => l.Level >= 2 && l.Level <= level).Select(l => (l.Level.ToString(), l.Credits)),
            await db.Data.QueryAsync("select reference, amount from drift_career_ledger where user_id = $1 and reason = 'level' order by id", r => (r.GetString(0), r.GetInt32(1)), CancellationToken.None, id));

        // spending is in the same ledger: after a purchase the lines still add up to the wallet, and it is what the page is told
        var part = cat.Parts.Values.Where(p => p.NeedsSlot is null && p.Price > 0).MinBy(p => p.Price)!;
        Assert.True(cat.StartCredits + expected >= part.Price);
        Assert.Null(await career.FitPartAsync(id, cat.StartCar, part.Slot, part.Id));
        Assert.Equal(cat.StartCredits + expected - part.Price, await Credits(db, id));
        Assert.Equal(await Credits(db, id), (await State(app, c, ann)).GetProperty("credits").GetInt64());
        await LedgerAddsUp(db, id);
    }

    [Fact]
    public async Task A_days_earnings_stop_at_the_cap()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var career = app.Services.GetRequiredService<Career>(); var cat = career.Catalogue;
        var id = await Person(db, "ann");
        var half = Career.MaxEarnedPerDay / 2 * 1000L / cat.DriftPer1000;   // drift points worth half the cap

        var a = await career.EarnAsync(id, Career.ByDrift, "a", half);
        Assert.Equal(half * cat.DriftPer1000 / 1000, a.Credits);
        Assert.True(a.Credits > 0 && a.Credits < Career.MaxEarnedPerDay);
        var b = await career.EarnAsync(id, Career.ByDrift, "b", 50_000_000);                 // far more than is left: what is left
        Assert.Equal(Career.MaxEarnedPerDay - a.Credits, b.Credits);
        var over = await career.EarnAsync(id, Career.ByTandem, "c", 50_000_000);             // the cap is the day's, whatever the reason
        Assert.Equal((0, 0), (over.Credits, over.Rewards));
        Assert.Equal(0, (await career.EarnAsync(id, Career.ByRaceOnline, "d", 1)).Credits);
        Assert.Equal(0L, await Count(db, "drift_career_ledger", "reference in ('c', 'd')"));   // nothing is booked for nothing
        // level rewards come on top of the cap, and the starting credits are no earning
        Assert.Equal((long)cat.StartCredits + Career.MaxEarnedPerDay + a.Rewards + b.Rewards, await Credits(db, id));
        Assert.Equal((long)Career.MaxEarnedPerDay, await db.Data.ScalarAsync<long>("select sum(amount)::bigint from drift_career_ledger where user_id = $1 and reason = 'drift'", CancellationToken.None, id));

        // the next day pays again
        await db.Data.ExecAsync("update drift_career_ledger set at = at - interval '1 day' where user_id = $1", CancellationToken.None, id);
        Assert.Equal(cat.RaceOnline[0], (await career.EarnAsync(id, Career.ByRaceOnline, "d", 1)).Credits);
        await LedgerAddsUp(db, id);
    }

    [Fact]
    public async Task The_career_goes_with_its_account_is_in_the_export_and_is_swept_with_people_who_are_gone()
    {
        var (db, app, c, ann) = await Start(); await using var _1 = db; await using var _2 = app;
        var career = app.Services.GetRequiredService<Career>(); var cat = career.Catalogue;
        var cleo = await PassRoomTests.GameAccount(app, c, "Cleo");
        var (annId, cleoId) = (await Person(db, "ann"), await Account(db, "Cleo"));
        var part = cat.Parts.Values.Where(p => p.NeedsSlot is null && p.Price > 0).MinBy(p => p.Price)!;
        foreach (var who in new[] { annId, cleoId }) { await Give(db, app, who, part.Price); Assert.Null(await career.FitPartAsync(who, cat.StartCar, part.Slot, part.Id)); }

        var export = await c.SendAsync(app.Req(HttpMethod.Get, "/api/games/export", cleo));
        Assert.Equal(HttpStatusCode.OK, export.StatusCode);
        var json = JsonDocument.Parse(await export.Content.ReadAsStringAsync()).RootElement;
        Assert.Equal(await Credits(db, cleoId), json.GetProperty("career").GetProperty("credits").GetInt64());
        Assert.Equal(cat.StartCar, Assert.Single(json.GetProperty("careerCars").EnumerateArray()).GetProperty("car").GetString());
        Assert.Equal(part.Id, Assert.Single(json.GetProperty("careerParts").EnumerateArray()).GetProperty("part").GetString());
        Assert.Contains(json.GetProperty("careerLedger").EnumerateArray(), l => l.GetProperty("reason").GetString() == "part" && l.GetProperty("amount").GetInt32() == -part.Price);

        Assert.Equal(HttpStatusCode.NoContent, (await Send(app, c, HttpMethod.Post, "/api/games/delete", cleo, new { password = PassRoomTests.Pw })).Status);
        foreach (var table in Tables) Assert.Equal((0L, true), (await Count(db, table, $"user_id = '{cleoId}'"), await Count(db, table, $"user_id = '{annId}'") > 0));

        // rows of somebody who is neither a hub person nor a games account go with the sweep, the others stay
        var gone = Guid.NewGuid();
        await Give(db, app, gone, part.Price); Assert.Null(await career.FitPartAsync(gone, cat.StartCar, part.Slot, part.Id));
        await app.Services.GetRequiredService<Owners>().SweepAsync();
        foreach (var table in Tables) Assert.Equal((0L, true), (await Count(db, table, $"user_id = '{gone}'"), await Count(db, table, $"user_id = '{annId}'") > 0));
    }

    [Fact]
    public void The_failure_codes_have_a_text_in_german_and_english()
    {
        foreach (var lang in new[] { "de", "en" })
        {
            var keys = Regex.Matches(File.ReadAllText(Path.Combine(Repo.Root, "src", "Drift", "wwwroot", "i18n", lang + ".js")), @"^\s*'([^']+)':", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToHashSet();
            foreach (var code in new[] { "car_unknown", "car_owned", "car_not_owned", "part_unknown", "part_needs", "credits_short", "start_car", "start_chosen" }) Assert.Contains("err." + code, keys);
        }
    }
}
