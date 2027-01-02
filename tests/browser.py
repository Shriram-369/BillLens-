"""Optional smoke test. Run in a disposable local database after starting both servers."""
import os
from uuid import uuid4
from pathlib import Path
from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1360, 'height': 1000})
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.set_default_timeout(18000)
    page.goto('http://localhost:5173/', wait_until='networkidle')
    page.get_by_text('Get started').first.click()
    for name, value in [('name','Demo User'), ('email',uuid4().hex+'@example.org'), ('password',uuid4().hex)]:
        page.locator('input[name='+name+']').fill(value)
    page.locator('form button').first.click()
    page.get_by_text('Analyze new bill').click()
    page.locator('input[multiple]').set_input_files([str(f) for f in sorted(Path('examples').glob('0[1-4]*.pdf'))])
    page.get_by_text('Analyze My Bill', exact=True).click()
    page.get_by_text('Check what we read').wait_for()
    assert page.get_by_text('Audit Results Dashboard').count() == 0
    page.get_by_role('button', name='Next: Run Audit').first.click()
    page.get_by_text('Audit Results Dashboard').wait_for()
    assert page.get_by_role('button', name='All Items').get_attribute('aria-pressed') == 'true'
    page.get_by_role('button', name='Show details for Paracetamol Tablets IP 650 mg').click()
    page.get_by_role('button', name='Full evidence').click()
    page.get_by_text('Common uses').wait_for()
    page.get_by_text('Possible side effects').wait_for()
    page.get_by_text('below the billed amount', exact=False).wait_for()
    page.keyboard.press('Escape')
    page.get_by_placeholder('Ask about a charge', exact=False).fill('MRI Brain Plain')
    page.get_by_role('button', name='Ask', exact=True).click()
    page.get_by_text('Bill summary',exact=True).wait_for()
    results = page.url
    page.get_by_role('button', name='मराठी').click(); page.wait_for_timeout(400)
    print('LANG marathi', page.get_by_text('तपासणी निकाल').count() > 0)
    page.get_by_role('button', name='EN', exact=True).click(); page.wait_for_timeout(300)
    page.locator('tbody tr', has_text='CBC').first.click()
    page.locator('.detail-row button.secondary').click()
    page.get_by_role('button', name='View original').click()
    page.locator('.viewer-page img').wait_for(); page.wait_for_timeout(800)
    print('VIEW highlight', page.locator('.viewer-mark').count(), page.get_by_text('could not be located').count())
    page.screenshot(path='/tmp/viewer.png')
    page.get_by_role('button', name='Close viewer').click()
    page.get_by_role('button', name='Close details').click()
    page.goto(results.replace('/results','/review'))
    page.get_by_text('Calculated Subtotal').wait_for()
    for w,h in ((1366,800),(375,812)):
        page.set_viewport_size({'width': w,'height': h}); page.wait_for_timeout(500)
        print('review overflow', w, page.evaluate('document.documentElement.scrollWidth-innerWidth'))
        page.screenshot(path=f'/tmp/review{w}.png', full_page=True)
    page.set_viewport_size({'width': 1366,'height': 800})
    page.locator('.rv-bar button').click()
    page.get_by_text('Audit Results Dashboard').wait_for()
    assert page.get_by_text('Track a clarification').count() == 0
    page.get_by_text('Generate clarification letter').first.click()
    page.wait_for_function("document.querySelector('textarea')?.value.includes('Sample Valley')")
    page.get_by_text('Save draft').click()
    page.get_by_text('Letter saved.').wait_for()
    page.set_viewport_size({'width': 375,'height': 812})
    page.get_by_text('Check Price').first.click()
    page.locator('input[aria-label="Search products"]').fill('strile hand gloves')
    page.get_by_role('button', name='Search', exact=True).click()
    page.get_by_text('Catalogue matches').wait_for()
    page.get_by_text('Surgical Rubber Gloves', exact=False).first.wait_for()
    assert page.evaluate('document.body.scrollWidth')<=375
    page.goto('http://localhost:5173/account/settings')
    page.on('dialog', lambda dialog: dialog.accept('DELETE'))
    page.get_by_text('Delete account', exact=True).click()
    page.wait_for_url('http://localhost:5173/')
    assert not errors,errors
    browser.close()
    print('Browser checks passed')
