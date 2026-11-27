import subprocess,getpass,time,json
from pathlib import Path
ADB=r'C:\Users\Sahan\AppData\Local\Android\Sdk\platform-tools\adb.exe'
OUT=Path(__file__).parent
def adb(*args):return subprocess.run([ADB,'-s','emulator-5554',*args],capture_output=True,timeout=30)
def tap(x,y):adb('shell','input','tap',str(x),str(y));time.sleep(.4)
def shot(name):
 (OUT/('android-'+name+'.png')).write_bytes(adb('exec-out','screencap','-p').stdout)
 print('CAPTURE '+name,flush=True)
print('Ready for password (hidden).',flush=True);password=getpass.getpass('Password: ')
tap(300,1050);adb('shell','input','text','snawarathne33@gmail.com');adb('shell','input','keyevent','4')
tap(300,1218);adb('shell','input','text',password);adb('shell','input','keyevent','4')
tap(500,1400);time.sleep(7);shot('signed-profile')
for name,x,y in [('discover',330,2280),('messages',740,2280),('home',110,2280)]:
 tap(x,y);time.sleep(3);shot(name)
adb('shell','input','tap','965','2280');time.sleep(2)
shot('profile-final')
crash=adb('logcat','-b','crash','-d','-t','100').stdout.decode(errors='replace')
(OUT/'android-crash-log.txt').write_text(crash,encoding='utf8')
