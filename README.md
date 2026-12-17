# Linn Social v1

Internet မလိုဘဲ local Wi-Fi / Hotspot ပေါ်မှာ သုံးတဲ့ app (Node.js သာ လိုသည်၊ npm install မလို)။

## Run
Windows / Mac / Linux: Node.js 18+ သွင်းပြီး `node server.js`
Android: Termux သွင်း → `pkg install nodejs` → folder ထဲဝင် → `node server.js`

## သုံးပုံ
1. Host စက်မှာ Hotspot ဖွင့်ပါ (သို့) router နဲ့ ချိတ်ပါ။
2. Host စက်မှာ `http://localhost:3000` ဖွင့်ပြီး အကောင့်အရင်ဖွင့်ပါ။ ဒီအကောင့်က Host ဖြစ်မယ်။
3. User တွေက တူညီတဲ့ Wi-Fi ချိတ်ပြီး terminal မှာပြတဲ့ `http://192.168.x.x:3000` ကို ဖွင့်ပါ။
4. Video ဖိုင် (mp4, webm, mp3, m4a) ကို `media/` ထဲ ထည့်ပါ။

## ကန့်သတ်ချက်
- HTTP ဖြစ်လို့ encryption မရှိပါ။ တခြားနေရာမှာ သုံးတဲ့ password ကို မသုံးပါနဲ့။
- Chat က အဖွဲ့ chat ဖြစ်ပြီး Host က ဖတ်/ဖျက်နိုင်ပါတယ်။
- Data ကို `data.json` မှာ သိမ်းသည်။ GitHub ပေါ် မတင်ပါနဲ့။
