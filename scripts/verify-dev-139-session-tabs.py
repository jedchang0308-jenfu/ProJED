"""A07 isolation test. Two pages, actual HTTP session client and sign-out watch, no network."""
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
bundle = subprocess.check_output(["node", "-e", r"""
const { buildSync } = require("esbuild");
const code = buildSync({
  stdin: { contents: `
    import { watchSignedOut } from "./src/services/platformLogout";
    import { HttpApiClient } from "./src/services/httpApi/httpApiClient";
    import { createHttpSessionAdapter } from "./src/services/httpApi/sessionAdapter";
    const client = new HttpApiClient();
    const session = createHttpSessionAdapter(client);
    const quick = location.pathname === "/quick-task/";
    const actor = { accountId:"a", contextId:"old" };
    client.bindExpectedActor(actor);
    window.probe = () => dispatchEvent(new Event("focus"));
    window.current = client.getExpectedActor;
    window.change = () => client.bindExpectedActor({accountId:"b",contextId:"new"});
    window.read = async () => {
      try { await client.request("/api/v1/workspaces"); return "ok"; }
      catch (err) { return err.code; }
    };
    window.stop = watchSignedOut("/api/v1/session", () => client.clearExpectedActor(),
      quick ? client.getExpectedActor : actor);
    window.recheck = () => session.getSession().then(()=>true,()=>false);
`, resolveDir: process.cwd() },
  write:false, bundle:true, format:"iife", define:{"import.meta.env.DEV":"false"}
}).outputFiles[0].contents;
process.stdout.write(code);
"""], cwd=ROOT).decode("utf-8")

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="msedge", headless=True)
    try:
        context = browser.new_context(service_workers="block")
        replies = []
        checks = []
        denied = True
        revoked = False

        def route(req):
            url = req.request.url
            assert req.request.method == 'GET'
            if url in ("https://projet.test/", "https://projet.test/quick-task/"):
                req.fulfill(content_type="text/html", body="<main></main>")
            elif url == "https://projet.test/api/v1/session":
                assert req.request.headers.get("x-jenfu-session-probe") == "v1"
                checks.append(req.request.frame.url)
                if revoked:
                    req.fulfill(status=401, json={"error": {"code": "ACTOR_INVALID"}})
                else:
                    req.fulfill(json={"data": {"localUserId": "a", "authContextId": "old",
                        "entry": "main", "email": None, "displayName": None,
                        "createdAt": 0, "expiresAt": 4102444800000}})
            elif url == "https://projet.test/api/v1/workspaces":
                replies.append(denied)
                if denied:
                    req.fulfill(status=403, json={"error": {"code": "ACCESS_DENIED"}})
                else:
                    req.fulfill(json={"data": []})
            else:
                req.abort()

        context.route("**/*", route)
        pages = []
        for path in ("/", "/quick-task/"):
            page = context.new_page()
            page.set_default_timeout(4000)
            page.goto("https://projet.test" + path)
            page.add_script_tag(content=bundle)
            pages.append(page)
        for page in pages:
            assert page.evaluate("read()") == "ACCESS_DENIED"
            assert page.evaluate("current().contextId") == "old"
            assert page.evaluate("recheck()")
        denied = False
        for page in pages:
            assert page.evaluate("read()") == "ok"
        # Even a successful login elsewhere may not be revoked by an older failed read.
        quick = pages[1]
        quick.evaluate("""() => {
            const original = window.fetch;
            window.fetch = () => new Promise(resolve => {
                window.release = () => { window.fetch = original; resolve(new Response(null,{status:401})); };
            });
            probe();
        }""")
        quick.wait_for_function("typeof window.release === 'function'")
        quick.evaluate("change(); release()")
        assert quick.evaluate("current().contextId") == "new"
        revoked = True
        for page in pages:
            page.evaluate("probe()")
            page.wait_for_function("current() === null")
            page.evaluate("stop()")
        assert set(checks) == {p.url for p in pages}
        assert replies == [True, True, False, False]
        print("PASS A07 two pages, passive probes, isolated 403, stale 401, revoked identity")
    finally:
        browser.close()
