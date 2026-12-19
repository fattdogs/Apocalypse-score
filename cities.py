import json,zipfile,io,urllib.request,pathlib
url='https://download.geonames.org/export/dump/cities15000.zip'
archive=pathlib.Path('.cache/cities15000.zip')
archive.parent.mkdir(exist_ok=True)
if not archive.exists(): urllib.request.urlretrieve(url,archive)
cities=[]
for row in zipfile.ZipFile(archive).read('cities15000.txt').decode().splitlines():
    f=row.split('\t')
    if abs(float(f[4]))>80:continue
    cities.append([int(f[14]),f[2],(f[10]+', ' if f[8]=='US' else '')+f[8],float(f[4]),float(f[5])])
pathlib.Path('public/cities.json').write_text(json.dumps([r[1:] for r in sorted(cities,reverse=True)],separators=(',',':')))
print(len(cities))
