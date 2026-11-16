"""Playwright 截图脚本 — 使用 Python playwright + 系统 Chrome"""
import os
import time
from playwright.sync_api import sync_playwright

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'screenshots')
os.makedirs(OUT, exist_ok=True)

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

PAGES = [
    ('http://localhost:3000/', '01-home', 2500),
    ('http://localhost:3000/login', '02-login', 2000),
    ('http://localhost:3000/register', '03-register', 2000),
    ('http://localhost:3000/forgot', '04-forgot', 2000),
    ('http://localhost:3000/admin/login', '06-admin-login', 2000),
]

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=CHROME,
        headless=True,
        args=['--no-sandbox', '--disable-setuid-sandbox', '--hide-scrollbars'],
    )
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=2)
    page = ctx.new_page()

    for url, name, wait in PAGES:
        file = f'{OUT}/{name}.png'
        print(f'📸  {url}  →  {name}.png')
        try:
            page.goto(url, wait_until='networkidle', timeout=15000)
            time.sleep(wait / 1000)
            page.screenshot(path=file, full_page=True)
        except Exception as e:
            print(f'   ❌ {name}: {e}')

    # Chat page — guest enter first
    print('📸  chat (guest enter)')
    try:
        page.goto('http://localhost:3000/', wait_until='networkidle', timeout=15000)
        time.sleep(1.5)
        btn = page.get_by_role('button', name='游客进入')
        if btn.count() > 0:
            btn.first.click()
            page.wait_for_url('**/chat', timeout=15000)
            time.sleep(3)
            page.screenshot(path=f'{OUT}/05-chat.png', full_page=True)
            print('   ✅ 05-chat.png')
        else:
            print('   ⚠️  guest button not found')
    except Exception as e:
        print(f'   ❌ chat: {e}')

    browser.close()

print('\n🎉 Done.')
