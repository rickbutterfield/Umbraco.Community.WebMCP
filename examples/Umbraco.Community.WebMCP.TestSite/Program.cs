
WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

#if UMBRACO_19
// Umbraco 19 upgrades a database irreversibly, and Umbraco 18 can't open it again. Give 19 its own file, so it never
// touches the one Umbraco 18 uses.
builder.Configuration["ConnectionStrings:umbracoDbDSN"] =
    "Data Source=|DataDirectory|/Umbraco19.sqlite.db;Cache=Shared;Foreign Keys=True;Pooling=True";
#endif

builder.CreateUmbracoBuilder()
    .AddBackOffice()
    .AddWebsite()
    .AddComposers()
    .Build();

WebApplication app = builder.Build();


await app.BootUmbracoAsync();


app.UseUmbraco()
    .WithMiddleware(u =>
    {
        u.UseBackOffice();
        u.UseWebsite();
    })
    .WithEndpoints(u =>
    {
        u.UseBackOfficeEndpoints();
        u.UseWebsiteEndpoints();
    });

await app.RunAsync();
