import React from 'react'
import {createRoot} from 'react-dom/client'
import {WebGate} from '../../packages/iam-session/src/web.jsx'
createRoot(document.getElementById('root')).render(
  <WebGate role="operator"><main dir="rtl" style={{fontFamily:'sans-serif',maxWidth:640,margin:'40px auto',padding:24}}><h1>آراما · پنل داخلی اپراتور</h1><p>این نسخه صرفاً برای محیط محلی و حساب ساختگی است. با پارامتر آزمایشی اجرا کنید.</p></main></WebGate>
)
