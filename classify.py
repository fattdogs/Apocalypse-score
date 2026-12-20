import json,pathlib,collections
groups=['grocery_store convenience_store supermarket farmers_market','pharmacy hospital urgent_care_clinic emergency_or_urgent_care_facility','hardware_store building_supply_store outdoor_gear sporting_goods_store tool_store','', 'hotel motel community_center hostel','gas_station fueling_station']
for tag in ['sf','clt','toaks']:
    rows=json.load(open('.cache/'+tag+'.json'))
    results=set()
    for lat,lon,name,_,addr,tax in rows:
        hierarchy=json.loads(tax or '{}').get('hierarchy',[])
        cat=next((i for i,g in enumerate(groups) if set(g.split()).intersection(hierarchy)), -1)
        if cat<0: name=addr=''
        results.add((lat,lon,name,str(cat),addr))
    print(tag,collections.Counter(p[3] for p in results))
    pathlib.Path('public/'+tag+'.json').write_text(json.dumps(sorted(results),separators=(',',':')))
