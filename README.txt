RecapYoon – အကုန်ပြည့်စုံ ဖိုင်များ (17 ဖိုင် + README)

A. Website + App တင်နည်း
1. GitHub > New repository > AiVideos_Editor > Public > Create repository
2. "uploading an existing file" နှိပ် > zip ဖြည်ထားတဲ့ ဖိုင်အားလုံးရွေး > Commit changes
3. vercel.com > Add New > Project > AiVideos_Editor > Import > Framework: Other > Deploy
4. ရလာတဲ့ link ကို Chrome မှာဖွင့် > "📲 App အဖြစ်ထည့်မယ်" (သို့) ⋮ > Add to Home screen = App

B. သုံးနည်း
1. Gemini API key တွေထည့် (aistudio.google.com/apikey, အခမဲ့၊ ၂-၃ ခုထည့်ရင် ပိုကောင်း)
2. Video ရွေး > ဘာသာပြန် (သို့) ကိုယ့်စာ paste > စာကြောင်းတွေ ပြင်/♂♀ ရွေး
3. အသံ engine: Gemini (သို့) Edge > Video ထုတ်

C. Edge အသံ (Nilar/Thiha) – မလိုရင် ကျော်
1. dash.cloudflare.com > Workers & Pages > Create Worker > Deploy
2. Edit code > အကုန်ဖျက် > edge-worker.js ထဲကစာ ကူးထည့် > Deploy
3. workers.dev link ကို site ရဲ့ "Edge Worker URL" ထဲထည့်
