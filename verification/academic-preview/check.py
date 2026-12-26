import pathlib
from playwright.sync_api import sync_playwright
from PIL import Image
root=pathlib.Path(__file__).parent
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/workspace/scratch/4f7487626caa/verify/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu','--disable-software-rasterizer','--disable-features=NetworkService,NetworkServiceInProcess'])
 page=b.new_page(viewport={'width':1200,'height':1200})
 for f in sorted(root.glob('*.html')):
  page.set_content(f.read_text(),wait_until='load')
  page.evaluate("Promise.all([...document.images].map(i=>i.decode()))")
  layers=page.evaluate("""Array.from(document.querySelectorAll('[data-academic-content="true"]')).filter(e=>e.scrollHeight>e.clientHeight+3||e.scrollWidth>e.clientWidth+3).map(e=>[e.dataset.academicLayer,e.scrollHeight,e.clientHeight,e.scrollWidth,e.clientWidth])""")
  print(f.name, "overflow:",layers,flush=True)
  png=root/(f.stem+'.png')
  page.locator('[data-academic-report-page]').first.screenshot(path=str(png))
  im=Image.open(png);im.thumbnail((840,850));im.save(png)
 b.close()
