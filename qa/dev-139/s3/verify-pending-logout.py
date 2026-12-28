'''Run with the projected DEV-023 STG bundle path. All HTTP requests are intercepted.'''
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

root = Path(sys.argv[1]).resolve(strict=True)
assert (root / 'quick-task/index.html').is_file()
account = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
original = '11111111-1111-4111-8111-111111111111'
target = 'a' * 32 + '.' + 'b' * 64


def verify(browser, mode):
    host = 'projed-stg-1055054506544.asia-east1.run.app'
    issuer = 'jenfu-platform-stg-1055054506544.asia-east1.run.app'
    session = original
    writes, proofs = [], []

    def respond(route):
        req = route.request
        url = urlparse(req.url)
        if req.method != 'GET':
            writes.append(req.method)
            return route.abort()
        if url.netloc == issuer and url.path == '/logout/projed':
            return route.fulfill(body='fixture', content_type='text/html')
        if url.netloc != host:
            return route.abort()
        if url.path == '/api/v1/session':
            if req.headers.get('x-projed-logout-target') == 'v1':
                proofs.append((req.headers.get('x-projed-expected-account-id'),
                               req.headers.get('x-projed-expected-context-id')))
                return route.fulfill(json={'target': target})
            now = int(time.time() * 1000)
            return route.fulfill(json={'data': dict(
                localUserId=account, authContextId=session, entry='main', createdAt=now,
                expiresAt=now + 3600000, email='test@example.invalid', displayName=None)})
        path = (root / url.path.lstrip('/')).resolve()
        if path.is_dir():
            path = (path / 'index.html').resolve()
        if path.is_relative_to(root) and path.is_file():
            return route.fulfill(path=str(path))
        return route.fulfill(status=404)

    context = browser.new_context(service_workers='block', viewport={'width': 390, 'height': 844})
    try:
        context.add_init_script("Object.defineProperty(navigator,'onLine',{get(){return sessionStorage.offline!=='yes'}})")
        context.route('**/*', respond)
        page = context.new_page()
        page.set_default_timeout(9000)
        page.goto('https://' + host + '/quick-task/')
        action = page.get_by_role('button', name='登出所有裝置…', exact=True)
        action.wait_for()
        assert not page.get_by_text('登出此裝置的 ProJet').count()
        page.evaluate("sessionStorage.offline='yes';window.dispatchEvent(new Event('offline'))")
        action.click()
        page.get_by_role('dialog').wait_for()
        assert page.evaluate("localStorage.getItem('projed.pendingGlobalLogout.v1').length") == 64
        page.reload()
        page.get_by_role('dialog').wait_for()
        assert not proofs and not writes
        if mode == 'cancel':
            page.get_by_text('取消待送').click()
            page.wait_for_function("!localStorage.getItem('projed.pendingGlobalLogout.v1')")
        else:
            if mode == 'changed':
                session = '22222222-2222-4222-8222-222222222222'
            page.evaluate("sessionStorage.offline='no';for(let i=0;i<2;i++)window.dispatchEvent(new Event('online'))")
            if mode == 'same':
                page.wait_for_url('https://' + issuer + '/logout/projed#' + target)
            else:
                page.get_by_text('原登入已變更或失效，不會登出其他帳號。').wait_for()
        assert proofs == ([(account, original)] if mode == 'same' else [])
        assert not writes
        print('PASS', mode, 'confirmation requests', len(proofs), 'writes', len(writes))
    finally:
        context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='msedge', headless=True)
    try:
        for scenario in ('same', 'changed', 'cancel'):
            verify(browser, scenario)
    finally:
        browser.close()
