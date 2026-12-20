import urllib.request as u, functools, gzip, json, mercantile as m, mapbox_vector_tile as vt
from pmtiles.reader import Reader
URL='https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-12-16.0/places.pmtiles'
@functools.lru_cache(256)
def get(offset,length):
    print(offset,length,flush=True)
    with u.urlopen(u.Request(URL,headers={'Range':f'bytes={offset}-{offset+length-1}'}),timeout=30) as res:
        data=res.read(length+1)
        assert len(data)==length, (res.headers.get('Content-Range'),len(data))
        return data
reader=Reader(get)
import math,time,concurrent.futures,pathlib
cache=pathlib.Path('.cache')
cache.mkdir(exist_ok=True)
def tile(t):
    path=cache/f'{t.x}-{t.y}.json'
    if path.exists():return json.loads(path.read_text())
    for i in range(4):
        try:
            raw=reader.get(t.z,t.x,t.y)
            break
        except Exception as e:
            print('retry',t,e)
            if i==3:raise
            time.sleep(1)
    result=[]
    if raw:
        for f in vt.decode(gzip.decompress(raw))['place']['features']:
            p=f['properties']
            x,y=f['geometry']['coordinates']
            if not (0<=x<4096 and 0<y<=4096) or p.get('operating_status')=='permanently_closed':continue
            lon=(t.x+x/4096)/16384*360-180
            lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(t.y+1-y/4096)/16384))))
            addr=json.loads(p.get('addresses') or '[{}]') or [{}]
            result.append([round(lat,5),round(lon,5),p.get('@name',''),p.get('basic_category',''),addr[0].get('freeform',''),p.get('taxonomy','')])
    path.write_text(json.dumps(result))
    return result
if __name__=='__main__':
    reader.header()
    for name,box in [('toaks',(-119.0,34.08,-118.71,34.31)),('sf',(-122.53,37.69,-122.32,37.88)),('clt',(-81.11,35.155,-80.76,35.36))]:
        with concurrent.futures.ThreadPoolExecutor(10) as pool:
            rows=sum(pool.map(tile,m.tiles(*box,zooms=14)),[])
        pathlib.Path('.cache/'+name+'.json').write_text(json.dumps(rows))
        print(name,len(rows))
