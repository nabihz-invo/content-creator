import cv2, numpy as np, json, sys
cap=cv2.VideoCapture(sys.argv[1])
fps=cap.get(cv2.CAP_PROP_FPS)
prev=None; rows=[]; i=0
while True:
    ok,f=cap.read()
    if not ok: break
    g=cv2.cvtColor(f,cv2.COLOR_BGR2GRAY)[40:780,:]
    s=cv2.Laplacian(g,cv2.CV_64F).var()
    small=cv2.resize(g,(120,186))
    m=0 if prev is None else float(np.mean(np.abs(small.astype(int)-prev.astype(int))))
    prev=small
    rows.append((i/fps,s,m)); i+=1
json.dump({'fps':fps,'rows':rows},open('analysis.json','w'))
print(fps,len(rows))
