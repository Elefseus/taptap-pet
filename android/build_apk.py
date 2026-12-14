import os, shutil, subprocess, sys, zipfile, datetime
from pathlib import Path
from PIL import Image

PROJ = Path(__file__).resolve().parent
SRC = PROJ.parent
SDK = Path(os.environ.get("ANDROID_SDK", SRC.parent / "_android_sdk")).resolve()
BT = SDK / "bt" / "android-14"
ANDROID_JAR = SDK / "plat" / "android-13" / "android.jar"
OUT = Path(os.environ.get("APK_OUT", SRC.parent / "taptap-tool" / "miaowu-beta.apk"))
DIST = PROJ / "dist" / "miaowu-beta.apk"
JAVA = shutil.which("java") or "java"
JAVAC = shutil.which("javac") or "javac"
AAPT2 = BT / "aapt2.exe"
ZIPALIGN = BT / "zipalign.exe"
D8_JAR = BT / "lib" / "d8.jar"
APKSIGNER_JAR = BT / "lib" / "apksigner.jar"

def run(cmd, cwd=PROJ):
    p = subprocess.run([str(c) for c in cmd], cwd=str(cwd), capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0:
        print("CMD FAILED:", " ".join(str(c) for c in cmd))
        print(p.stdout[-1500:])
        print(p.stderr[-1500:])
        raise SystemExit(1)
    return p

# 1. sync web assets
www = PROJ / "assets" / "www"
www.mkdir(parents=True, exist_ok=True)
for name in ("index.html", "style.css", "game.js"):
    shutil.copyfile(SRC / name, www / name)

# 2. launcher icons
icon = Image.open(SRC / "art" / "icon.png").convert("RGBA")
for density, size in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
    d = PROJ / "res" / ("mipmap-" + density)
    d.mkdir(parents=True, exist_ok=True)
    icon.resize((size, size), Image.LANCZOS).save(d / "ic_launcher.png")

# 3. clean build
shutil.rmtree(PROJ / "build", ignore_errors=True)
for sub in ("gen", "classes", "dex"):
    (PROJ / "build" / sub).mkdir(parents=True, exist_ok=True)

# 4. aapt2 compile + link
run([AAPT2, "compile", "--dir", "res", "-o", "build/res.zip"])
run([AAPT2, "link", "-o", "build/base.apk", "-I", ANDROID_JAR, "--manifest", "AndroidManifest.xml",
     "-A", "assets", "--java", "build/gen", "--auto-add-overlay", "build/res.zip"])

# 5. javac + d8
run([JAVAC, "--release", "8", "-encoding", "UTF-8", "-classpath", ANDROID_JAR, "-d", "build/classes",
     "build/gen/com/elef/miaowu/R.java", "src/com/elef/miaowu/MainActivity.java"])
classes_jar = PROJ / "build" / "classes.jar"
with zipfile.ZipFile(classes_jar, "w", zipfile.ZIP_DEFLATED) as z:
    root = PROJ / "build" / "classes"
    for dirpath, _, files in os.walk(root):
        for f in files:
            fp = Path(dirpath) / f
            z.write(fp, fp.relative_to(root).as_posix())
run([JAVA, "-cp", D8_JAR, "com.android.tools.r8.D8", "--release", "--lib", ANDROID_JAR,
     "--output", "build/dex", "build/classes.jar"])
dex = PROJ / "build" / "dex" / "classes.dex"
if not dex.exists():
    raise SystemExit("classes.dex not generated")

# 6. package dex into APK
shutil.copyfile(PROJ / "build" / "base.apk", PROJ / "build" / "unsigned.apk")
with zipfile.ZipFile(PROJ / "build" / "unsigned.apk", "a", zipfile.ZIP_DEFLATED) as z:
    z.write(dex, "classes.dex")

# 7. zipalign
run([ZIPALIGN, "-f", "4", "build/unsigned.apk", "build/aligned.apk"])

# 8. signing key (generate once, keep in keystore/)
KEYDIR = PROJ / "keystore"
KEYDIR.mkdir(exist_ok=True)
KEY = KEYDIR / "miaowu-key.pk8"
CERT = KEYDIR / "miaowu-cert.pem"
if not (KEY.exists() and CERT.exists()):
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.x509.oid import NameOID
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Elef Studio"),
                      x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Elef Studio"),
                      x509.NameAttribute(NameOID.COUNTRY_NAME, "CN")])
    now = datetime.datetime.utcnow()
    cert = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
            .public_key(key.public_key()).serial_number(x509.random_serial_number())
            .not_valid_before(now - datetime.timedelta(days=1))
            .not_valid_after(now + datetime.timedelta(days=10000))
            .add_extension(x509.BasicConstraints(ca=True, path_length=None), critical=True)
            .sign(key, hashes.SHA256()))
    KEY.write_bytes(key.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    CERT.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    print("generated signing key/cert")

# 9. sign
OUT.parent.mkdir(parents=True, exist_ok=True)
DIST.parent.mkdir(parents=True, exist_ok=True)
run([JAVA, "-jar", APKSIGNER_JAR, "sign", "--key", KEY, "--cert", CERT,
     "--min-sdk-version", "24", "--out", OUT, "build/aligned.apk"])
shutil.copyfile(OUT, DIST)

# 10. verify
v = run([JAVA, "-jar", APKSIGNER_JAR, "verify", "--verbose", "--print-certs", OUT])
print((v.stdout or v.stderr)[:600])
b = subprocess.run([str(AAPT2), "dump", "badging", str(OUT)], capture_output=True, text=True, encoding="utf-8", errors="replace")
print((b.stdout or "")[:500])
with zipfile.ZipFile(OUT) as z:
    names = z.namelist()
print("APK entries:", [n for n in names if n.startswith("assets/") or n in ("classes.dex", "AndroidManifest.xml", "resources.arsc")])
print("APK size:", OUT.stat().st_size)
print("OUT:", OUT)
