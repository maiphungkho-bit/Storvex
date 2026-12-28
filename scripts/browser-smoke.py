"""Optional integration smoke: local Chromium with mocked authenticated Apps Script responses."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import json, subprocess, time, tempfile
server=subprocess.Popen(['node','scripts/dev.mjs'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 time.sleep(1)
 data=dict(schema=1,revision=1,products=[dict(id='product-001',sku='SP001',name='Sản phẩm thử',barcode='TEST-001',unitId='unit-each',active=True,min=0,max=0,price=1000,salePrice=2000)],categories=[],units=[dict(id='unit-each',name='Cái',ratio=1,active=True)],suppliers=[],customers=[],documents=[],ledger=[],audit=[],settings=dict(currency='VND',lowDays=90))
 bc=dict(ok=True,rows=[],sessions=[],templates=[],history=[],jobs=[],settings=dict(sound=False,vibration=False,delay=800,continuous=True))
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
  for width,height in [(1280,800),(390,844)]:
   page=browser.new_page(viewport=dict(width=width,height=height),accept_downloads=True)
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   def api(route):
    req=route.request
    if req.method=='GET': result=dict(mode='live',configured=True,authenticated=True,version='1.2.0')
    else:
     body=req.post_data_json;cmd=body.get('command')
     if 'action=list' in req.url: result=dict(ok=True,data=data)
     elif cmd=='barcode.list': result=bc
     else: result=dict(ok=True)
    route.fulfill(status=200,content_type='application/json',body=json.dumps(result))
   page.route('**/api/index?*',api)
   page.goto('http://127.0.0.1:3000/')
   page.locator('[data-act=barcode-open]').click()
   page.locator('#bc-input').fill('TEST-001');page.locator('#bc-input').press('Enter')
   assert 'Sản phẩm thử' in page.locator('#bc-result').inner_text()
   page.locator('#bc-mode').select_option('receipt')
   for i in range(100):
    page.locator('#bc-input').fill('TEST-001');page.locator('#bc-input').press('Enter')
   assert page.locator('[data-bc-qty="0"]').input_value()=='100'
   page.locator('[data-bc-tab=labels]').click()
   page.locator('[data-bc=label-preview]').click();page.locator('#bc-label-preview canvas').wait_for()
   page.locator('#bc-copies').fill('500')
   with page.expect_download(timeout=60000) as dl:page.locator('[data-bc=pdf]').click()
   path=Path(dl.value.path());assert path.read_bytes().startswith(b'%PDF-');print(f'{width}x{height}: 100 HID events, label canvas, 500-label PDF {path.stat().st_size} bytes')
   assert not errors, errors
   page.close()
  browser.close()
finally:
 server.terminate();server.wait()
