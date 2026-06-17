'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function StreamerLogin() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [lightMode, setLightMode] = useState(false)
  const router = useRouter()

  useEffect(() => {
    const saved = localStorage.getItem('lightMode')
    if (saved === 'true') setLightMode(true)
  }, [])

  const toggleLightMode = () => {
    const next = !lightMode
    setLightMode(next)
    localStorage.setItem('lightMode', String(next))
  }

  const handleLogin = async () => {
    if (!password.trim()) {
      setError('비밀번호를 입력해주세요.')
      return
    }
    setLoading(true)
    setError('')

    // chat_guest 비밀코드 먼저 체크
    const { data: chatCode } = await supabase
      .from('passwords')
      .select('password, is_active')
      .eq('role', 'chat_guest')
      .single()

    if (chatCode && chatCode.password === password.trim() && chatCode.is_active) {
      router.push('/streamer/chat-only')
      return
    }

    if (!username.trim()) {
      setError('닉네임과 비밀번호를 입력해주세요.')
      setLoading(false)
      return
    }

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('username', username)
      .eq('password', password)
      .single()

    if (error || !data) {
      setError('닉네임 또는 비밀번호가 틀렸습니다.')
      setLoading(false)
      return
    }

    if (data.role === 'chat_guest') {
      router.push('/streamer/chat-only')
      return
    }
    if (data.role === 'admin') {
      sessionStorage.setItem('role', 'admin')
      sessionStorage.setItem('username', '관리자')
      router.push('/admin/dashboard')
    } else if (data.role === 'streamer' || data.role === 'manager') {
      sessionStorage.setItem('role', 'streamer')
      sessionStorage.setItem('username', data.username)
      sessionStorage.setItem('userRole', data.role)
      router.push('/streamer/dashboard')
    } else {
      setError('접근 권한이 없습니다.')
    }
    setLoading(false)
  }

  const lm = lightMode

  return (
    <div className={`min-h-screen flex items-center justify-center ${lm ? 'bg-gray-100' : 'bg-gray-950'}`}>
      <div className={`p-8 rounded-2xl shadow-xl w-full max-w-sm relative ${lm ? 'bg-white' : 'bg-gray-900'}`}>
        <button
          onClick={toggleLightMode}
          className={`absolute top-4 right-4 w-8 h-8 rounded-lg flex items-center justify-center border transition ${lm ? 'bg-gray-100 border-gray-300 text-gray-700' : 'bg-gray-800 border-gray-700 text-gray-300'}`}
        >
          {lm ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
          )}
        </button>
        <div className="flex justify-center mb-4">
          <img src="/logo.png" alt="로고" className="w-20 h-20 rounded-full object-cover" />
        </div>
        <h1 className={`text-2xl font-bold text-center mb-2 ${lm ? 'text-gray-900' : 'text-white'}`}>스유리</h1>
        <p className={`text-center text-sm mb-6 ${lm ? 'text-gray-500' : 'text-gray-400'}`}>관계자 외 출입금지</p>
        <input
          type="text"
          placeholder="닉네임"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
          lang="ko"
          inputMode="text"
          autoComplete="off"
          className={`w-full rounded-lg px-4 py-3 mb-3 outline-none focus:ring-2 focus:ring-blue-500 ${lm ? 'bg-gray-100 text-gray-900 border border-gray-200' : 'bg-gray-800 text-white'}`}
        />
        <input
          type="password"
          placeholder="비밀번호"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
          className={`w-full rounded-lg px-4 py-3 mb-3 outline-none focus:ring-2 focus:ring-blue-500 ${lm ? 'bg-gray-100 text-gray-900 border border-gray-200' : 'bg-gray-800 text-white'}`}
        />
        {error && <p className="text-red-400 text-sm mb-3">{error}</p>}
        <button
          onClick={handleLogin}
          disabled={loading}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold py-3 rounded-lg transition"
        >
          {loading ? '확인 중...' : '입장'}
        </button>
      </div>
    </div>
  )
}