import cv2, numpy as np, json
B=np.load('smallboxes2.npy')
F=8000.0
# index -> (name, kind)   kind: town | area
names={31:("Wind God Island","area"),32:("Baprysyra","town"),33:("Saltpetersburg","town"),34:("Seketh","town"),
 36:None,39:("Driftwood","town"),40:("Union City","town"),41:("Dalthaal Oasis","area"),42:("Vemvitis","town"),
 43:("Haven","town"),44:("Redwall","town"),45:("Wreck of Kryma","area"),46:("Jubilee Bayou","area"),47:("Lataris City","town"),
 48:("Ruins of Oplea","area"),49:("Redrock Mines","town"),50:("Redrock Mountains","area"),51:("Saltriver Junction","town"),
 52:("Kobolt Peak","area"),53:("The Whistling Prarie","area"),54:("Phoenix Landing","town"),55:("The Frothing Isles","area"),
 56:("The Dust Dunes","area"),57:("The Wasteland","area"),58:("Arcadia Ranch","town"),59:("August Valley","area"),
 60:("Everfall Forest","area"),64:("The Bubbling Brine","area"),65:("Bullfer's Bluffs","area"),66:("Gallows","town"),
 67:("Diamond Lake","area"),69:("Moug Shathrün","area")}
P=[]; kill=[]
def add(name,kind,boxes):
    x0=min(b[0] for b in boxes); y0=min(b[1] for b in boxes); x1=max(b[0]+b[2] for b in boxes); y1=max(b[1]+b[3] for b in boxes)
    hh=max(b[3] for b in boxes)
    P.append(dict(name=name,kind=kind,x=round((x0+x1)/2/F,4),y=round((y0+y1)/2/F,4),size=int(hh)))
    kill.extend(boxes)
for i,v in names.items():
    if v: add(v[0],v[1],[B[i]])
add("Adagyenzai","town",[B[35]])
add("Ruins of Nenec","area",[B[37],B[38]])
add("Seasurge City","town",[B[62],B[63]])
# small Adagyenzai capital under the shield (not caught: find it)
g=cv2.imread('grey_4096.png')
P.sort(key=lambda p:-p['size'])
for p in P: print(p)
json.dump(P,open('places_raw.json','w'))
np.save('placekill.npy',np.array([[int(v) for v in b] for b in kill]))
