using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);
var apiBase = new Uri(builder.Configuration["Raffle:ApiBaseUrl"] ?? "https://ntaxi-campaign.st-soft.eu/");
var audience = Origin(builder.Configuration["Raffle:WebsiteOrigin"] ?? "https://6106.bg");
var secret = builder.Configuration["DRAW_WEBSITE_TOKEN"] ?? "";
var monitors = builder.Configuration.GetSection("Raffle:AllowedMonitorOrigins").Get<string[]>() ?? [];
var development = builder.Environment.IsDevelopment();
if (secret.Length < 32 || (apiBase.Scheme != "https" && !(development && apiBase.IsLoopback)))
    throw new InvalidOperationException("Configure DRAW_WEBSITE_TOKEN (32+ characters) and HTTPS Raffle:ApiBaseUrl.");
if (monitors.Length == 0) throw new InvalidOperationException("Configure Raffle:AllowedMonitorOrigins with the Monitor HTTPS origins.");
var allowedMonitors = monitors.Select(Origin).ToHashSet(StringComparer.OrdinalIgnoreCase);
if (!development && (new Uri(audience).Scheme != "https" || allowedMonitors.Any(x => new Uri(x).Scheme != "https")))
    throw new InvalidOperationException("Website and Monitor origins must use HTTPS.");

builder.Services.Configure<FormOptions>(o => o.ValueLengthLimit = 1024);
builder.Services.AddDistributedMemoryCache();
builder.Services.AddSession(o => {
    o.Cookie.Name = "__Host-ntaxi-draw"; o.Cookie.HttpOnly = true;
    o.Cookie.SecurePolicy = CookieSecurePolicy.Always; o.Cookie.SameSite = SameSiteMode.Lax;
    o.Cookie.Path = "/"; o.Cookie.IsEssential = true; o.IdleTimeout = TimeSpan.FromMinutes(15);
});
builder.Services.AddAntiforgery(o => {
    o.HeaderName = "X-CSRF-Token"; o.Cookie.Name = "__Host-ntaxi-draw-csrf";
    o.Cookie.SecurePolicy = CookieSecurePolicy.Always; o.Cookie.SameSite = SameSiteMode.Strict;
    o.Cookie.HttpOnly = true; o.Cookie.Path = "/";
});
builder.Services.AddHttpClient("campaign", c => {
    c.BaseAddress = apiBase; c.Timeout = TimeSpan.FromMinutes(3);
    c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
    c.DefaultRequestHeaders.Add("X-Draw-Audience", audience);
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false }).RemoveAllLoggers();
builder.Services.AddRateLimiter(o => {
    o.RejectionStatusCode = 429;
    o.AddPolicy("launch", c => RateLimitPartition.GetFixedWindowLimiter(c.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
var app = builder.Build();
app.UseRateLimiter();
app.UseCookiePolicy(new CookiePolicyOptions {
    OnAppendCookie = cookie => {
        if (cookie.CookieName == "__Host-ntaxi-draw" && cookie.Context.Items["drawExpiry"] is DateTimeOffset expires)
            cookie.CookieOptions.MaxAge = TimeSpan.FromSeconds(Math.Max(0, Math.Min(900, (int)(expires - DateTimeOffset.UtcNow).TotalSeconds)));
    }
});
app.UseSession();
app.Use(async (c, next) => {
    c.Response.Headers["X-Content-Type-Options"] = "nosniff";
    c.Response.Headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https: blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://ntaxi-campaign.st-soft.eu https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.googletagmanager.com; frame-src 'self' https://ntaxi-campaign.st-soft.eu; base-uri 'self'; form-action 'self'";
    await next(c);
});
// Run before static files and the SPA fallback. Every spelling/case/trailing slash is guarded.
app.Use(async (c, next) => {
    var protectedPath = c.Request.Path.StartsWithSegments("/tombola/draw") || c.Request.Path.StartsWithSegments("/api/tombola/draw");
    if (!protectedPath) { await next(c); return; }
    c.Response.Headers.CacheControl = "no-store";
    c.Response.Headers["Referrer-Policy"] = "no-referrer";
    c.Response.Headers["X-Frame-Options"] = "DENY";
    c.Response.Headers["Content-Security-Policy"] += "; frame-ancestors 'none'";
    if (!c.Request.IsHttps && !(development && IPAddress.IsLoopback(c.Connection.RemoteIpAddress ?? IPAddress.None))) {
        await Fail(c, 403, "https_required"); return;
    }
    if (c.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } size) size.MaxRequestBodySize = 4096;
    try { await next(c); }
    catch (DrawError e) { await Fail(c, e.Status, e.Code); }
    catch (AntiforgeryValidationException) { await Fail(c, 403, "invalid_csrf"); }
    catch (BadHttpRequestException) { await Fail(c, 400, "invalid_request"); }
    catch (JsonException) { await Fail(c, 400, "invalid_request"); }
    catch (HttpRequestException) { await Fail(c, 503, "campaign_unavailable"); }
    catch (OperationCanceledException) when (!c.RequestAborted.IsCancellationRequested) { await Fail(c, 504, "campaign_timeout"); }
});

app.MapPost("/tombola/draw", async (HttpContext c, IHttpClientFactory clients) => {
    if (!allowedMonitors.Contains(c.Request.Headers.Origin.ToString())) throw new DrawError(403, "invalid_monitor_origin");
    if (!c.Request.HasFormContentType || c.Request.ContentLength > 4096) throw new DrawError(400, "invalid_draw_ticket");
    var form = await c.Request.ReadFormAsync(c.RequestAborted);
    var code = form["drawCode"].ToString();
    if (code.Length is < 32 or > 512 || code.Any(ch => !char.IsAsciiLetterOrDigit(ch) && ch is not '-' and not '_' and not '+' and not '/' and not '='))
        throw new DrawError(400, "invalid_draw_ticket");
    var grant = await Call(c, clients, "exchange", new { code }, false);
    if (grant.ValueKind != JsonValueKind.Object || !grant.TryGetProperty("sessionToken", out var tokenValue) || tokenValue.ValueKind != JsonValueKind.String ||
        !grant.TryGetProperty("session", out var info) || info.ValueKind != JsonValueKind.Object ||
        !info.TryGetProperty("expiresAtUtc", out var expiryValue) || expiryValue.ValueKind != JsonValueKind.String || !expiryValue.TryGetDateTimeOffset(out var expires))
        throw new DrawError(502, "invalid_campaign_response");
    var token = tokenValue.GetString();
    if (string.IsNullOrEmpty(token) || expires <= DateTimeOffset.UtcNow) throw new DrawError(502, "invalid_campaign_response");
    var absoluteLimit = DateTimeOffset.UtcNow.AddMinutes(15);
    if (expires > absoluteLimit) expires = absoluteLimit;
    // The browser receives a framework-generated random session ID, never the API token.
    // Prevent the session cookie from outliving the absolute API expiry; API checks still apply on every call.
    c.Items["drawExpiry"] = expires;
    c.Session.Clear(); c.Session.SetString("apiToken", token);
    c.Session.SetString("expires", expires.ToString("O"));
    await c.Session.CommitAsync(c.RequestAborted);
    c.Response.StatusCode = 303; c.Response.Headers.Location = "/tombola/draw";
}).RequireRateLimiting("launch");

app.MapGet("/tombola/draw", async (HttpContext c, IHttpClientFactory clients, IWebHostEnvironment env) => {
    await Call(c, clients, "state", new { });
    var shell = Path.Combine(env.WebRootPath, "app-shell.html");
    if (!File.Exists(shell)) shell = Path.Combine(env.WebRootPath, "index.html");
    c.Response.ContentType = "text/html; charset=utf-8";
    await c.Response.SendFileAsync(shell, c.RequestAborted);
});
app.MapGet("/api/tombola/draw/state", async (HttpContext c, IHttpClientFactory clients, IAntiforgery csrf) => {
    var session = await Call(c, clients, "state", new { });
    return Results.Json(new { session, csrfToken = csrf.GetAndStoreTokens(c).RequestToken });
});
app.MapPost("/api/tombola/draw/{action}", async (string action, HttpContext c, IHttpClientFactory clients, IAntiforgery csrf) => {
    if (action is not ("shuffle" or "finish" or "logout")) return Results.NotFound();
    SessionToken(c);
    if (!string.Equals(c.Request.Headers.Origin, audience, StringComparison.OrdinalIgnoreCase)) throw new DrawError(403, "invalid_origin");
    await csrf.ValidateRequestAsync(c);
    if (c.Request.ContentLength > 4096) throw new DrawError(400, "invalid_request");
    object body = new { };
    if (action != "logout") {
        if (!c.Request.HasJsonContentType()) throw new DrawError(400, "invalid_request");
        var input = await c.Request.ReadFromJsonAsync<JsonElement>(c.RequestAborted);
        var field = action == "shuffle" ? "requestId" : "roundId";
        if (input.ValueKind != JsonValueKind.Object || !input.TryGetProperty(field, out var value) || value.ValueKind != JsonValueKind.String ||
            !Guid.TryParse(value.GetString(), out var id) || id == Guid.Empty) throw new DrawError(400, "invalid_request");
        body = new Dictionary<string, Guid> { [field] = id };
    }
    var result = await Call(c, clients, action, body);
    if (action == "logout") Clear(c);
    return Results.Json(result);
});

// Unrecognized protected routes never fall through to a public HTML file.
app.Use(async (c, next) => {
    if (c.GetEndpoint() is null && (c.Request.Path.StartsWithSegments("/tombola/draw") || c.Request.Path.StartsWithSegments("/api"))) {
        await Fail(c, 404, "route_not_found"); return;
    }
    await next(c);
});
app.UseWhen(c => !c.Request.Path.StartsWithSegments("/tombola/draw") && !c.Request.Path.StartsWithSegments("/api"), branch => branch.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = c => {
    if (c.File.Name.EndsWith(".html", StringComparison.OrdinalIgnoreCase)) c.Context.Response.Headers.CacheControl = "no-cache";
}}));
app.MapFallback(async (HttpContext c, IWebHostEnvironment env) => {
    if (c.Request.Path.StartsWithSegments("/tombola/draw") || c.Request.Path.StartsWithSegments("/api")) { await Fail(c, 404, "route_not_found"); return; }
    if (!HttpMethods.IsGet(c.Request.Method) && !HttpMethods.IsHead(c.Request.Method)) { c.Response.StatusCode = 405; return; }
    if (Path.HasExtension(c.Request.Path)) { c.Response.StatusCode = 404; return; }
    // Preserve the existing prerendered pages, use the app shell for all other React routes.
    var route = c.Request.Path.Value!.Trim('/');
    var file = route.Length == 0 ? "index.html" : new[] { "application", "services", "contact", "download-app", "privacy", "terms" }.Contains(route) ? route + ".html" : "app-shell.html";
    var path = Path.Combine(env.WebRootPath, file);
    if (!File.Exists(path)) path = Path.Combine(env.WebRootPath, "index.html");
    c.Response.Headers.CacheControl = "no-cache"; c.Response.ContentType = "text/html; charset=utf-8";
    await c.Response.SendFileAsync(path, c.RequestAborted);
});
app.Run();

static string Origin(string value) {
    if (!Uri.TryCreate(value, UriKind.Absolute, out var u) || u.Scheme is not ("http" or "https") ||
        u.AbsolutePath != "/" || u.Query != "" || u.Fragment != "" || u.UserInfo != "")
        throw new InvalidOperationException("Specify an origin without path, query or credentials.");
    return u.GetLeftPart(UriPartial.Authority);
}
static void Clear(HttpContext c) {
    c.Session.Clear();
    c.Response.Cookies.Delete("__Host-ntaxi-draw", new CookieOptions { Secure = true, HttpOnly = true, Path = "/", SameSite = SameSiteMode.Lax });
    c.Response.Cookies.Delete("__Host-ntaxi-draw-csrf", new CookieOptions { Secure = true, HttpOnly = true, Path = "/", SameSite = SameSiteMode.Strict });
}
static string SessionToken(HttpContext c) {
    var token = c.Session.GetString("apiToken");
    if (string.IsNullOrEmpty(token) || !DateTimeOffset.TryParse(c.Session.GetString("expires"), out var expiry) || expiry <= DateTimeOffset.UtcNow) {
        Clear(c); throw new DrawError(403, "draw_session_required");
    }
    return token;
}
static async Task<JsonElement> Call(HttpContext c, IHttpClientFactory clients, string action, object body, bool session = true) {
    using var request = new HttpRequestMessage(HttpMethod.Post, "raffle/draw-session/" + action) { Content = JsonContent.Create(body) };
    if (session) request.Headers.Add("X-Draw-Session", SessionToken(c));
    using var response = await clients.CreateClient("campaign").SendAsync(request, c.RequestAborted);
    if (!response.IsSuccessStatusCode) {
        var code = "campaign_operation_failed";
        try {
            var error = await response.Content.ReadFromJsonAsync<JsonElement>(c.RequestAborted);
            if (error.ValueKind == JsonValueKind.Object && error.TryGetProperty("code", out var e) && e.ValueKind == JsonValueKind.String &&
                e.GetString() is { Length: > 0 and < 90 } candidate && candidate.All(x => char.IsAsciiLetterOrDigit(x) || x == '_')) code = candidate;
        } catch (JsonException) { }
        if (session && response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) Clear(c);
        throw new DrawError((int)response.StatusCode, code);
    }
    try { return await response.Content.ReadFromJsonAsync<JsonElement>(c.RequestAborted); }
    catch (JsonException) { throw new DrawError(502, "invalid_campaign_response"); }
}
static async Task Fail(HttpContext c, int status, string code) {
    c.Response.StatusCode = status;
    var message = code switch {
        "draw_session_required" or "invalid_draw_session" or "invalid_draw_ticket" => "Отворете защитеното теглене от Monitor. Сесията може да е изтекла.",
        "invalid_monitor_origin" => "Адресът на Monitor не е разрешен в настройките на сайта.",
        "invalid_origin" or "invalid_csrf" => "Невалидна заявка. Презаредете страницата.",
        "campaign_unavailable" or "campaign_timeout" => "Няма връзка с Campaign API. Опитайте отново.",
        _ => "Операцията не е изпълнена. Код: " + code
    };
    await c.Response.WriteAsJsonAsync(new { code, message });
}
sealed class DrawError(int status, string code) : Exception(code) { public int Status { get; } = status; public string Code { get; } = code; }
