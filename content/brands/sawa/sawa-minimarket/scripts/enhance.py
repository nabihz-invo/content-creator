import cv2, numpy as np, sys, os
def enhance(f, W=1080):
    f=f[0:788,:]
    # light denoise of compression blocks
    f=cv2.fastNlMeansDenoisingColored(f,None,3,3,5,15)
    h,w=f.shape[:2]; H=int(h*W/w)
    up=cv2.resize(f,(W,H),interpolation=cv2.INTER_LANCZOS4)
    # local contrast (CLAHE on L)
    lab=cv2.cvtColor(up,cv2.COLOR_BGR2LAB); L,a,b=cv2.split(lab)
    L=cv2.createCLAHE(clipLimit=1.6,tileGridSize=(8,8)).apply(L)
    up=cv2.cvtColor(cv2.merge([L,a,b]),cv2.COLOR_LAB2BGR)
    # unsharp (two radii)
    g1=cv2.GaussianBlur(up,(0,0),2.2); up=cv2.addWeighted(up,1.5,g1,-0.5,0)
    g2=cv2.GaussianBlur(up,(0,0),0.9); up=cv2.addWeighted(up,1.35,g2,-0.35,0)
    # saturation + slight warmth + contrast curve
    hsv=cv2.cvtColor(up,cv2.COLOR_BGR2HSV).astype(np.float32)
    hsv[...,1]=np.clip(hsv[...,1]*1.15,0,255)
    up=cv2.cvtColor(hsv.astype(np.uint8),cv2.COLOR_HSV2BGR).astype(np.float32)/255
    up=0.5+(up-0.5)*1.06
    up[...,2]*=1.02; up[...,0]*=0.985
    up=np.clip(up,0,1)
    return (up*255).astype(np.uint8)
if __name__=='__main__':
    src,dst=sys.argv[1],sys.argv[2]
    for fn in sorted(os.listdir(src)):
        out=enhance(cv2.imread(os.path.join(src,fn)))
        cv2.imwrite(os.path.join(dst,fn.replace('.png','.jpg')),out,[cv2.IMWRITE_JPEG_QUALITY,90])
