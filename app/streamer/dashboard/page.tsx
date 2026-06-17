'use client'

declare global {
  interface MouseEvent { _longPress?: any; _fired?: boolean }
  interface TouchEvent { _longPress?: any; _fired?: boolean }
}

import { useState, useEffect, useRef, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Calendar, MessageCircle, Music, Handshake, Monitor, Gamepad2 } from 'lucide-react'

const tabs = [
  { id: 'gaenban', label: '갠방', icon: Monitor, iconCustom: false },
  { id: 'sunicon', label: '수니콘', icon: Music, iconCustom: false },
  { id: 'dopamine', label: '도파민', icon: Gamepad2, iconCustom: false },
  { id: 'promise', label: '약속플', icon: Handshake, iconCustom: false },
  { id: 'requests', label: '팬프요청', icon: MessageCircle, iconCustom: false },
]

export default function StreamerDashboard() {
  const [activeTab, setActiveTab] = useState('gaenban')
  const [visibleTabs, setVisibleTabs] = useState<string[]>(['gaenban', 'sunicon', 'dopamine', 'promise', 'requests'])
  const [showTalk, setShowTalk] = useState(true)
  const [popup, setPopup] = useState<string | null>(null)
  const [showChat, setShowChat] = useState(false)
  const [showCoinPopup, setShowCoinPopup] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const lastReadAtRef = useRef<string>('')
  const [lightMode, setLightMode] = useState(false)
  const [showAdminPopup, setShowAdminPopup] = useState(false)
  const [onlineUsers, setOnlineUsers] = useState<string[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [adminPassword, setAdminPassword] = useState('')
  const [adminError, setAdminError] = useState('')
  const [popupMarquee, setPopupMarquee] = useState(false)
  const router = useRouter()

  const markAsRead = () => {
    const now = new Date().toISOString()
    lastReadAtRef.current = now
    localStorage.setItem('chatLastReadAt', now)
    setUnreadCount(0)
  }

  const toggleLightMode = () => {
    const next = !lightMode
    setLightMode(next)
    localStorage.setItem('lightMode', String(next))
  }

  useEffect(() => {
    console.log('활성 채널 수:', (supabase as any).getChannels?.()?.length ?? 'N/A')
    setActiveTab(localStorage.getItem('activeTab') || 'gaenban')
    setLightMode(localStorage.getItem('lightMode') === 'true')
    lastReadAtRef.current = localStorage.getItem('chatLastReadAt') || ''
    const role = sessionStorage.getItem('role')
    if (role !== 'streamer' && role !== 'admin' && role !== 'manager') {
      router.push('/streamer')
      return
    }
    const username = sessionStorage.getItem('username') || ''
    if (role === 'admin' || username === '관리자') setIsAdmin(true)
    fetchPopup()
    fetchUnread()
    supabase.from('tab_visibility').select('*').then(({ data }) => {
      if (data) {
        const visible = data.filter((r: any) => r.visible !== false).map((r: any) => r.tab_id)
        if (visible.length > 0) setVisibleTabs(visible)
        const talkRow = data.find((r: any) => r.tab_id === 'talk')
        if (talkRow) setShowTalk(talkRow.visible !== false)
      }
    })
    const msgChannel = supabase.channel('unread-messages')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const sender = payload.new?.sender
        const target = payload.new?.target
        const username = sessionStorage.getItem('username') || 'streamer'
        if (sender !== username && sender !== 'streamer') {
          if (!target || target === username) {
            setShowChat(prev => {
              if (!prev) setUnreadCount(c => c + 1)
              return prev
            })
          }
        }
      })
      .subscribe()
    const channel = supabase.channel('popup-changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'popups' }, () => fetchPopup())
      .subscribe()

    const currentUser = sessionStorage.getItem('username') || 'streamer'
    const presenceChannel = supabase.channel('online-users', { config: { presence: { key: currentUser } } })
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState()
        const users = Object.keys(state).filter(u => u !== currentUser)
        setOnlineUsers(users)
      })
      .on('presence', { event: 'join' }, ({ key }) => {
        if (key !== currentUser) {
          setOnlineUsers(prev => [...new Set([...prev, key])])
        }
      })
      .on('presence', { event: 'leave' }, ({ key }) => {
        setOnlineUsers(prev => prev.filter(u => u !== key))
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({ username: currentUser, online_at: new Date().toISOString() })
        }
      })

    return () => { supabase.removeChannel(channel); supabase.removeChannel(msgChannel); supabase.removeChannel(presenceChannel) }
  }, [])

  const fetchUnread = async () => {
    const lastReadAt = lastReadAtRef.current
    const username = sessionStorage.getItem('username') || 'streamer'
    let query = supabase.from('messages').select('id', { count: 'exact' })
      .neq('sender', username)
      .neq('sender', 'streamer')
      .or(`target.is.null,target.eq.${username}`)
    if (lastReadAt) query = query.gt('created_at', lastReadAt)
    const { count } = await query
    setUnreadCount(count || 0)
  }

  const fetchPopup = async () => {
    const role = sessionStorage.getItem('role')
    const username = sessionStorage.getItem('username') || ''
    if (role === 'manager') return
    const { data } = await supabase.from('popups').select('content, is_marquee').eq('target', 'streamer').eq('is_active', true).order('created_at', { ascending: false }).limit(1)
    if (data && data.length > 0) {
      setPopup(data[0].content)
      setPopupMarquee(data[0].is_marquee || false)
    }
  }

  const handleLogout = () => {
    sessionStorage.removeItem('role')
    sessionStorage.removeItem('username')
    sessionStorage.removeItem('userRole')
    router.push('/streamer')
  }

  const handleAdminLogin = async () => {
    const { data } = await supabase.from('passwords').select('password').eq('role', 'admin').single()
    if (data && data.password === adminPassword) {
      sessionStorage.setItem('role', 'admin')
      router.push('/admin/dashboard')
    } else {
      setAdminError('비밀번호가 틀렸습니다.')
    }
  }

  return (
    <div className={`min-h-screen ${lightMode ? 'bg-gray-100 text-gray-900' : 'bg-gray-950 text-white'}`}>
      {showCoinPopup && <CoinMemoPopup lightMode={lightMode} onClose={() => setShowCoinPopup(false)} />}
      {showAdminPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className={`rounded-2xl p-6 max-w-sm w-full mx-4 shadow-xl ${lightMode ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'}`}>
            <h2 className="text-lg font-bold mb-4">🔒 관리자 입장</h2>
            <input type="password" placeholder="관리자 비밀번호" value={adminPassword} onChange={e => setAdminPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleAdminLogin()} className={`w-full rounded-lg px-4 py-3 mb-3 outline-none ${lightMode ? 'bg-gray-100 border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'}`} />
            {adminError && <p className="text-red-400 text-sm mb-3">{adminError}</p>}
            <div className="flex gap-2">
              <button onClick={handleAdminLogin} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">입장</button>
              <button onClick={() => { setShowAdminPopup(false); setAdminPassword(''); setAdminError('') }} className={`flex-1 py-2 rounded-lg text-sm ${lightMode ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700 text-white'}`}>취소</button>
            </div>
          </div>
        </div>
      )}
      <header className={`border-b px-6 py-4 flex items-center justify-between ${lightMode ? 'bg-white border-gray-200' : 'bg-gray-900 border-gray-800'}`}>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold">스유리 숙제</h1>
          {isAdmin && onlineUsers.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {onlineUsers.map(u => (
                <span key={u} className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${lightMode ? 'bg-green-100 text-green-700' : 'bg-green-600/20 text-green-400'}`}>
                  <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block"></span>
                  {u}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          <button onClick={toggleLightMode} className={`w-8 h-8 rounded-lg flex items-center justify-center transition ${lightMode ? 'text-gray-500 hover:text-gray-700' : 'text-gray-400 hover:text-white'}`}>
            {lightMode ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
            )}
          </button>
          <button onClick={() => setShowAdminPopup(true)} className={`text-xs ${lightMode ? 'text-gray-400 hover:text-gray-600' : 'text-gray-600 hover:text-gray-400'}`}>관리자</button>
          <button onClick={handleLogout} className={`text-sm ${lightMode ? 'text-gray-600 hover:text-gray-900' : 'text-gray-400 hover:text-white'}`}>로그아웃</button>
        </div>
      </header>
      <div className={`border-b px-6 flex gap-1 overflow-x-auto justify-center ${lightMode ? 'bg-white border-gray-200' : 'bg-gray-900 border-gray-800'}`}>
        {tabs.filter(tab => visibleTabs.includes(tab.id)).map((tab) => (
          <button key={tab.id} onClick={() => { setActiveTab(tab.id); localStorage.setItem('activeTab', tab.id) }} className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition ${activeTab === tab.id ? 'border-blue-500 text-blue-500' : `border-transparent ${lightMode ? 'text-gray-500 hover:text-gray-900' : 'text-gray-400 hover:text-white'}`}`}>
            <tab.icon size={16} />
            {tab.label}
          </button>
        ))}
      </div>
      {popup && (
        <div className={`w-full ${lightMode ? 'bg-blue-50 border-b border-blue-200' : 'bg-blue-950/40 border-b border-blue-800/40'}`}>
          <div className="flex items-center gap-2 px-3 py-2">
            <div className="flex-1 text-sm text-blue-300 text-center truncate" style={{ animation: popupMarquee ? 'blink 1.2s ease-in-out infinite' : 'none' }}>
              {popup}
              <style>{`@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.2; } }`}</style>
            </div>
            <button onClick={() => setPopup(null)} className="text-blue-400 hover:text-blue-200 text-xs flex-shrink-0 ml-1">✕</button>
          </div>
        </div>
      )}
      <main className="max-w-screen-xl mx-auto w-full px-4 sm:px-6 py-6">
        <div className={activeTab === 'gaenban' ? '' : 'hidden'}><GaenbanTab darkMode={true} lightMode={lightMode} /></div>
        <div className={activeTab === 'sunicon' ? '' : 'hidden'}><SuniconTab darkMode={true} lightMode={lightMode} onGoToDopamine={(key) => { setActiveTab('dopamine'); localStorage.setItem('activeTab', 'dopamine'); localStorage.setItem('dopamine_selectedRound', key) }} /></div>
        <div className={activeTab === 'dopamine' ? '' : 'hidden'}><DopamineTabStandalone lightMode={lightMode} key={activeTab === 'dopamine' ? localStorage.getItem('dopamine_selectedRound') || 'default' : 'hidden'} /></div>
        <div className={activeTab === 'promise' ? '' : 'hidden'}><PromisePlaySection darkMode={true} lightMode={lightMode} /></div>
        <div className={activeTab === 'requests' ? '' : 'hidden'}><RequestsAndMessagesTab darkMode={true} lightMode={lightMode} /></div>
      </main>
      {showTalk && <ChatPopup showChat={showChat} setShowChat={setShowChat} lightMode={lightMode} unreadCount={unreadCount} markAsRead={markAsRead} />}
      {showTalk && <button
        onClick={() => { setShowChat(!showChat); if (!showChat) markAsRead() }}
        className="fixed bottom-20 right-6 z-50 w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center shadow-xl transition text-xl"
        style={{ position: 'fixed' }}
      >
        <span className="relative">
          💬
          {unreadCount > 0 && (
            <span className="absolute -top-3 -right-3 min-w-[20px] h-5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center px-1">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </span>
      </button>}
      <ScrollToTop />
    </div>
  )
}

function CoinMemoPopup({ lightMode, onClose }: { lightMode: boolean, onClose: () => void }) {
  const [coinMemo, setCoinMemo] = useState('')
  const [coinMemoId, setCoinMemoId] = useState<string | null>(null)
  const [coinSaved, setCoinSaved] = useState(false)
  const lm = lightMode
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'

  useEffect(() => {
    supabase.from('coin_memo').select('*').limit(1).then(({ data }) => {
      if (data && data.length > 0) { setCoinMemo(data[0].content || ''); setCoinMemoId(data[0].id) }
    })
  }, [])

  const saveCoinMemo = async () => {
    if (coinMemoId) {
      await supabase.from('coin_memo').update({ content: coinMemo, updated_at: new Date().toISOString() }).eq('id', coinMemoId)
    } else {
      const { data } = await supabase.from('coin_memo').insert({ content: coinMemo }).select().single()
      if (data) setCoinMemoId(data.id)
    }
    setCoinSaved(true)
    setTimeout(() => setCoinSaved(false), 3000)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className={`${card} rounded-2xl p-5 w-full max-w-sm shadow-xl`}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
            <h2 className="text-base font-bold">메모장</h2>
          </div>
          <button onClick={onClose} className={`text-lg leading-none ${lm ? 'text-gray-400 hover:text-gray-700' : 'text-gray-500 hover:text-white'}`}>✕</button>
        </div>
        <textarea
          value={coinMemo}
          onChange={e => setCoinMemo(e.target.value)}
          placeholder="메모를 입력하세요..."
          rows={10}
          className={`w-full rounded-lg px-3 py-2 text-sm outline-none resize-none ${input}`}
        />
        {coinSaved && <p className="text-green-400 text-xs mt-2 text-center">✅ 저장됐어요!</p>}
        <div className="flex gap-2 mt-3">
          <button onClick={saveCoinMemo} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">저장</button>
          <button onClick={onClose} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>닫기</button>
        </div>
      </div>
    </div>
  )
}

function ScrollToTop() {
  const [visible, setVisible] = useState(false)
  const [bottom, setBottom] = useState(32)

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 200)
    }
    window.addEventListener('scroll', onScroll)
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  if (!visible) return null

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="fixed right-6 z-50 w-10 h-10 rounded-full bg-gray-700 hover:bg-gray-600 text-white flex items-center justify-center shadow-lg transition"
      style={{ bottom: `${bottom}px` }}
    >
      ↑
    </button>
  )
}

function ScheduleTab({ lightMode }: { lightMode: boolean }) {
  const [currentDate, setCurrentDate] = useState(new Date())
  const [schedules, setSchedules] = useState<any[]>([])
  const [selectedDate, setSelectedDate] = useState<string | null>(new Date().toISOString().slice(0, 10))
  const [showForm, setShowForm] = useState(false)
  const [showTimeCalc, setShowTimeCalc] = useState(false)
  const [editItem, setEditItem] = useState<any>(null)
  const [coinMemo, setCoinMemo] = useState('')
  const [coinMemoId, setCoinMemoId] = useState<string | null>(null)
  const [coinSaved, setCoinSaved] = useState(false)
  const [form, setForm] = useState({ title: '', date: '', end_date: '', time: '', coordinate: '', memo: '', color: 'yellow', broadcast_time: '', rest_time: '', repeat_yearly: false })
  const [lastColor, setLastColor] = useState('yellow')
  const [timeCalc, setTimeCalc] = useState({ broadcast_h: '', broadcast_m: '', broadcast_s: '', rest_h: '', rest_m: '', rest_s: '' })
  const [timeResult, setTimeResult] = useState<string | null>(null)
  const [timeFilter, setTimeFilter] = useState({ from: '', to: '' })
  const [timeSummary, setTimeSummary] = useState<{label: string, broadcast: string, rest: string, count: number} | null>(null)

  useEffect(() => {
    fetchSchedules()
    fetchCoinMemo()
    const channel = supabase.channel('schedule-changes').on('postgres_changes', { event: '*', schema: 'public', table: 'schedules' }, () => fetchSchedules()).subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  const fetchSchedules = async () => {
    const { data } = await supabase.from('schedules').select('*').order('date').order('time', { nullsFirst: false })
    if (data) { setSchedules(data); if (data.length > 0) { const last = [...data].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]; setLastColor(last.color || 'yellow') } }
  }

  const fetchCoinMemo = async () => {
    const { data } = await supabase.from('coin_memo').select('*').limit(1)
    if (data && data.length > 0) { setCoinMemo(data[0].content || ''); setCoinMemoId(data[0].id) }
  }

  const saveCoinMemo = async () => {
  if (coinMemoId) {
    const { error } = await supabase
      .from('coin_memo')
      .update({ content: coinMemo, updated_at: new Date().toISOString() })
      .eq('id', coinMemoId)
    if (error) console.error(error)
  } else {
    const { data, error } = await supabase
      .from('coin_memo')
      .insert({ content: coinMemo })
      .select()
      .single()
    if (data) setCoinMemoId(data.id)
    if (error) console.error(error)
  }
  // fetchCoinMemo() 호출 제거 - 로컬 state가 이미 최신
  setCoinSaved(true)
  setTimeout(() => setCoinSaved(false), 3000)
}

  const calcTime = () => {
    const toSec = (h: string, m: string, s: string) => (parseInt(h) || 0) * 3600 + (parseInt(m) || 0) * 60 + (parseInt(s) || 0)
    const bSec = toSec(timeCalc.broadcast_h, timeCalc.broadcast_m, timeCalc.broadcast_s)
    const rSec = toSec(timeCalc.rest_h, timeCalc.rest_m, timeCalc.rest_s)
    const total = bSec - rSec
    if (total < 0) { setTimeResult('방송시간보다 잠방시간이 더 길어요!'); return }
    const h = Math.floor(total / 3600); const m = Math.floor((total % 3600) / 60); const s = total % 60
    setTimeResult(`총 방송시간: ${h}시간 ${m}분 ${s}초`)
  }

  const calcTimeSummary = () => {
    if (!timeFilter.from || !timeFilter.to) return
    const toSec = (timeStr: string) => { if (!timeStr) return 0; const parts = timeStr.split(':'); return (parseInt(parts[0]) || 0) * 3600 + (parseInt(parts[1]) || 0) * 60 + (parseInt(parts[2]) || 0) }
    const secToStr = (sec: number) => { const h = Math.floor(sec / 3600); const m = Math.floor((sec % 3600) / 60); const s = sec % 60; return `${h}시간 ${m}분 ${s}초` }
    const filtered = schedules.filter(s => { if (!s.date) return false; return s.date >= timeFilter.from && s.date <= timeFilter.to })
    const totalBroadcast = filtered.reduce((acc, s) => acc + toSec(s.broadcast_time), 0)
    const totalRest = filtered.reduce((acc, s) => acc + toSec(s.rest_time), 0)
    setTimeSummary({ label: `${timeFilter.from} ~ ${timeFilter.to}`, broadcast: secToStr(totalBroadcast), rest: secToStr(totalRest), count: filtered.length })
  }

  const handleSubmit = async () => {
    if (!form.title || !form.date) return
    const insertData: any = { title: form.title, date: form.date, time: form.time || null, coordinate: form.coordinate || null, memo: form.memo || null, color: form.color, broadcast_time: form.broadcast_time || null, rest_time: form.rest_time || null, repeat_yearly: form.repeat_yearly, created_by: sessionStorage.getItem('username') || 'streamer' }
    if (form.end_date) insertData.end_date = form.end_date
    if (editItem) {
      await supabase.from('schedules').update(insertData).eq('id', editItem.id)
      await supabase.from('logs').insert({ action: '일정 수정', detail: `${form.date} - ${form.title}`, created_by: sessionStorage.getItem('username') || 'streamer' })
    } else {
      await supabase.from('schedules').insert(insertData)
      if (form.repeat_yearly) { for (let y = 1; y <= 5; y++) { const nextYear = String(parseInt(form.date.slice(0, 4)) + y); const nextDate = nextYear + form.date.slice(4); await supabase.from('schedules').insert({ ...insertData, date: nextDate, end_date: form.end_date ? nextYear + form.end_date.slice(4) : null }) } }
      await supabase.from('logs').insert({ action: '일정 추가', detail: `${form.date} - ${form.title}`, created_by: sessionStorage.getItem('username') || 'streamer' })
    }
    setForm({ title: '', date: '', end_date: '', time: '', coordinate: '', memo: '', color: 'yellow', broadcast_time: '', rest_time: '', repeat_yearly: false }); setEditItem(null); setShowForm(false); fetchSchedules()
  }

  const handleDelete = async (id: string, title: string) => {
    if (!confirm(`${title}을(를) 삭제할까요?`)) return
    await supabase.from('schedules').delete().eq('id', id)
    await supabase.from('logs').insert({ action: '일정 삭제', detail: title, created_by: sessionStorage.getItem('username') || 'streamer' })
    setSelectedDate(null); fetchSchedules()
  }

  const handleEdit = (s: any) => {
    setEditItem(s)
    setForm({ title: s.title, date: s.date, end_date: s.end_date || '', time: s.time || '', coordinate: s.coordinate || '', memo: s.memo || '', color: s.color || 'yellow', broadcast_time: s.broadcast_time || '', rest_time: s.rest_time || '', repeat_yearly: false })
    setShowForm(true)
  }

  const colorMap: Record<string, string> = { yellow: 'bg-yellow-400', pink: 'bg-pink-400', sky: 'bg-sky-400', green: 'bg-green-400' }
  const colorBarMap: Record<string, string> = { yellow: 'bg-yellow-400/70', pink: 'bg-pink-400/70', sky: 'bg-sky-400/70', green: 'bg-green-400/70' }
  const year = currentDate.getFullYear(); const month = currentDate.getMonth()
  const firstDay = new Date(year, month, 1).getDay(); const daysInMonth = new Date(year, month + 1, 0).getDate()
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1)
  const getDateStr = (day: number) => `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  const getSchedulesForDay = (dateStr: string) => schedules.filter(s => { const end = s.end_date || s.date; return dateStr >= s.date && dateStr <= end })
  const isStartDate = (s: any, dateStr: string) => s.date === dateStr
  const isEndDate = (s: any, dateStr: string) => (s.end_date || s.date) === dateStr
  const isMultiDay = (s: any) => s.end_date && s.end_date !== s.date
  const selectedSchedules = selectedDate ? schedules.filter(s => { const end = s.end_date || s.date; return selectedDate >= s.date && selectedDate <= end }) : []
  const today = new Date().toISOString().slice(0, 10)

  const lm = lightMode
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const subCard = lm ? 'bg-gray-50 text-gray-900' : 'bg-gray-800 text-white'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'
  const tHeader = lm ? '#e2e8f0' : '#1e293b'
  const tHeaderBorder = lm ? '3px solid #cbd5e1' : '3px solid #4b5563'
  const tEven = lm ? '#f8fafc' : '#1a2234'
  const tOdd = lm ? '#f1f5f9' : '#0d1117'
  const tDate = lm ? '#e2e8f0' : '#1e293b'
  const tBorder = lm ? '2px solid #cbd5e1' : '2px solid #4b5563'
  const tHeaderText = lm ? '#475569' : '#9ca3af'

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      <div className="flex-1 min-w-0 w-full">
        <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-3">
              <button onClick={() => setCurrentDate(new Date(year, month - 1))} className={`px-3 py-1 rounded-lg text-sm ${btn}`}>◀</button>
              <h2 className="text-lg font-bold">{year}년 {month + 1}월</h2>
              <button onClick={() => setCurrentDate(new Date(year, month + 1))} className={`px-3 py-1 rounded-lg text-sm ${btn}`}>▶</button>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setShowTimeCalc(true)} className={`px-4 py-2 rounded-lg text-sm ${btn}`}>⏱ 시간계산</button>
            <button onClick={() => { setShowForm(!showForm); setEditItem(null); setForm(f => ({...f, color: lastColor, date: selectedDate || f.date})) }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 일정 추가</button>
          </div>
        </div>

        {showTimeCalc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
            <div className={`${card} rounded-2xl p-6 max-w-sm w-full mx-4 shadow-xl max-h-[90vh] overflow-y-auto`}>
              <h2 className="text-lg font-bold mb-4">⏱ 시간 계산기</h2>
              <div className={`rounded-xl p-4 mb-4 ${subCard}`}>
                <p className="text-sm font-medium mb-3">📊 기간별 시간 합계</p>
                <div className="flex flex-col gap-2 mb-3">
                  <div><p className={`text-xs ${subText} mb-1`}>시작날짜</p><input type="date" value={timeFilter.from} onChange={e => setTimeFilter({...timeFilter, from: e.target.value})} className={`w-full rounded-lg px-2 py-1.5 text-sm outline-none ${input}`} /></div>
                  <div><p className={`text-xs ${subText} mb-1`}>종료날짜</p><input type="date" value={timeFilter.to} onChange={e => setTimeFilter({...timeFilter, to: e.target.value})} className={`w-full rounded-lg px-2 py-1.5 text-sm outline-none ${input}`} /></div>
                </div>
                <button onClick={calcTimeSummary} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm mb-3">조회</button>
                {timeSummary && <div className={`rounded-lg p-3 ${lm ? 'bg-gray-100' : 'bg-gray-700'}`}><p className={`text-xs ${subText} mb-2`}>{timeSummary.label} 합계</p><p className="text-sm font-medium">📺 총 방송시간: <span className="text-blue-500">{timeSummary.broadcast}</span></p><p className="text-sm font-medium mt-1">😴 총 잠방시간: <span className="text-purple-500">{timeSummary.rest}</span></p><p className={`text-xs ${subText} mt-2`}>({timeSummary.count}개 일정 기준)</p></div>}
              </div>
              <div className={`rounded-xl p-4 ${subCard}`}>
                <p className="text-sm font-medium mb-3">🧮 직접 계산</p>
                <div className="mb-3"><p className={`text-xs ${subText} mb-1`}>방송시간</p><div className="flex gap-2"><input type="number" placeholder="시" value={timeCalc.broadcast_h} onChange={e => setTimeCalc({...timeCalc, broadcast_h: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="분" value={timeCalc.broadcast_m} onChange={e => setTimeCalc({...timeCalc, broadcast_m: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="초" value={timeCalc.broadcast_s} onChange={e => setTimeCalc({...timeCalc, broadcast_s: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div></div>
                <div className="mb-3"><p className={`text-xs ${subText} mb-1`}>잠방시간</p><div className="flex gap-2"><input type="number" placeholder="시" value={timeCalc.rest_h} onChange={e => setTimeCalc({...timeCalc, rest_h: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="분" value={timeCalc.rest_m} onChange={e => setTimeCalc({...timeCalc, rest_m: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="초" value={timeCalc.rest_s} onChange={e => setTimeCalc({...timeCalc, rest_s: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div></div>
                {timeResult && <p className={`text-sm font-medium mb-3 p-3 rounded-lg ${lm ? 'bg-gray-100' : 'bg-gray-700'}`}>{timeResult}</p>}
                <button onClick={calcTime} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">계산</button>
              </div>
              <button onClick={() => { setShowTimeCalc(false); setTimeResult(null); setTimeCalc({ broadcast_h: '', broadcast_m: '', broadcast_s: '', rest_h: '', rest_m: '', rest_s: '' }); setTimeSummary(null) }} className={`w-full mt-3 py-2 rounded-lg text-sm ${btn}`}>닫기</button>
            </div>
          </div>
        )}

        {showForm && (
          <div className={`${card} rounded-xl p-4 mb-4`}>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <input placeholder="제목 *" value={form.title} onChange={e => setForm({...form, title: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 ${input}`} />
              <div><p className={`text-xs ${subText} mb-1`}>시작날짜 *</p><input type="date" value={form.date} onChange={e => setForm({...form, date: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div>
              <div><p className={`text-xs ${subText} mb-1`}>종료날짜 (선택)</p><input type="date" value={form.end_date} onChange={e => setForm({...form, end_date: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div>
              <div><p className={`text-xs ${subText} mb-1`}>시간 (선택)</p><input type="time" value={form.time} onChange={e => setForm({...form, time: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div>
              <input placeholder="좌표 (선택)" value={form.coordinate} onChange={e => setForm({...form, coordinate: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <div className="col-span-2"><p className={`text-xs ${subText} mb-1`}>방송시간 (선택)</p><div className="flex gap-2"><input type="number" placeholder="시간" value={form.broadcast_time.split(':')[0] || ''} onChange={e => setForm({...form, broadcast_time: `${e.target.value}:${form.broadcast_time.split(':')[1] || '00'}:${form.broadcast_time.split(':')[2] || '00'}`})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="분" value={form.broadcast_time.split(':')[1] || ''} onChange={e => setForm({...form, broadcast_time: `${form.broadcast_time.split(':')[0] || '00'}:${e.target.value}:${form.broadcast_time.split(':')[2] || '00'}`})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="초" value={form.broadcast_time.split(':')[2] || ''} onChange={e => setForm({...form, broadcast_time: `${form.broadcast_time.split(':')[0] || '00'}:${form.broadcast_time.split(':')[1] || '00'}:${e.target.value}`})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div></div>
              <div className="col-span-2"><p className={`text-xs ${subText} mb-1`}>잠방시간 (선택)</p><div className="flex gap-2"><input type="number" placeholder="시간" value={form.rest_time.split(':')[0] || ''} onChange={e => setForm({...form, rest_time: `${e.target.value}:${form.rest_time.split(':')[1] || '00'}:${form.rest_time.split(':')[2] || '00'}`})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="분" value={form.rest_time.split(':')[1] || ''} onChange={e => setForm({...form, rest_time: `${form.rest_time.split(':')[0] || '00'}:${e.target.value}:${form.rest_time.split(':')[2] || '00'}`})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /><input type="number" placeholder="초" value={form.rest_time.split(':')[2] || ''} onChange={e => setForm({...form, rest_time: `${form.rest_time.split(':')[0] || '00'}:${form.rest_time.split(':')[1] || '00'}:${e.target.value}`})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div></div>
              <input placeholder="메모 (선택)" value={form.memo} onChange={e => setForm({...form, memo: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 ${input}`} />
            </div>
            <div className="mb-3"><p className={`text-xs ${subText} mb-2`}>색상 선택:</p><div className="flex gap-3 flex-wrap">{[{ key: 'pink', label: '갠방' }, { key: 'yellow', label: '합방/공방' }, { key: 'sky', label: '수니그룹' }, { key: 'green', label: '생일' }].map(({ key, label }) => (<button key={key} onClick={() => setForm({...form, color: key})} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition ${form.color === key ? 'ring-2 ring-gray-900' : ''} ${colorMap[key]}`}>{label}</button>))}</div></div>
            <div className="mb-3"><label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={form.repeat_yearly} onChange={e => setForm({...form, repeat_yearly: e.target.checked})} className="w-4 h-4" /><span className={`text-sm ${subText}`}>매년반복 (향후 5년 자동등록)</span></label></div>
            <div className="flex gap-2">
              <button onClick={handleSubmit} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">{editItem ? '수정' : '저장'}</button>
              <button onClick={() => { setShowForm(false); setEditItem(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
            </div>
          </div>
        )}

        <div className={`${card} rounded-xl p-4 mb-4`}>
          <div className="grid grid-cols-7 mb-2">{['일','월','화','수','목','금','토'].map(d => (<div key={d} className={`text-center text-xs ${subText} py-1 font-medium`}>{d}</div>))}</div>
          <div className="grid grid-cols-7">
            {Array(firstDay).fill(null).map((_, i) => <div key={`empty-${i}`} className="h-10 sm:h-14" />)}
            {days.map(day => {
              const dateStr = getDateStr(day)
              const daySchedules = getSchedulesForDay(dateStr)
              return (
                <div key={day} onClick={() => setSelectedDate(dateStr === selectedDate ? null : dateStr)} className={`relative h-10 sm:h-14 cursor-pointer border border-transparent ${selectedDate === dateStr ? 'bg-blue-600/20 rounded-lg' : lm ? 'hover:bg-gray-100' : 'hover:bg-gray-800'}`}>
                  <span className={`absolute top-1 left-2 text-sm ${selectedDate === dateStr ? 'text-blue-400 font-bold' : ''}`}>{day}</span>
                  <div className="absolute bottom-1 left-0 right-0 flex flex-col gap-0.5 px-0.5">
                    {daySchedules.map(s => { const start = isStartDate(s, dateStr); const end = isEndDate(s, dateStr); const multi = isMultiDay(s); return (<div key={s.id} className={`h-1.5 ${colorBarMap[s.color] || colorBarMap.yellow} ${multi ? (start ? 'rounded-l-full ml-1' : end ? 'rounded-r-full mr-1' : '') : 'rounded-full mx-1'}`} />) })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div className="flex gap-4 mb-4 px-1 flex-wrap">{[{ key: 'pink', label: '갠방' }, { key: 'yellow', label: '합방/공방' }, { key: 'sky', label: '수니그룹' }, { key: 'green', label: '생일' }].map(({ key, label }) => (<div key={key} className="flex items-center gap-1.5"><div className={`w-3 h-3 rounded-full ${colorMap[key]}`} /><span className={`text-xs ${subText}`}>{label}</span></div>))}</div>

        {selectedDate && (
          <div className={`${card} rounded-xl p-4`}>
            <h3 className="font-medium mb-3">{selectedDate} 일정</h3>
            {selectedSchedules.length === 0 ? <p className={`${subText} text-sm`}>일정이 없어요</p> : (
              selectedSchedules.map(s => (
                <div key={s.id} className={`flex items-start gap-3 p-3 rounded-lg mb-2 ${subCard}`}>
                  <div className={`w-3 h-3 rounded-full mt-1 flex-shrink-0 ${colorMap[s.color] || 'bg-yellow-400'}`} />
                  <div className="flex-1">
                    <p className="font-medium text-sm">{s.title}</p>
                    {s.end_date && s.end_date !== s.date && <p className={`text-xs ${subText}`}>{s.date} ~ {s.end_date}</p>}
                    {s.time && <p className={`text-xs ${subText}`}>시간: {s.time}</p>}
                    {s.broadcast_time && <p className={`text-xs ${subText}`}>방송시간: {s.broadcast_time}</p>}
                    {s.rest_time && <p className={`text-xs ${subText}`}>잠방시간: {s.rest_time}</p>}
                    {s.coordinate && <p className={`text-xs ${subText}`}>좌표: {s.coordinate}</p>}
                    {s.memo && <p className={`text-xs ${subText}`}>메모: {s.memo}</p>}
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => handleEdit(s)} className="text-blue-400 hover:text-blue-300 text-xs">수정</button>
                    <button onClick={() => handleDelete(s.id, s.title)} className="text-red-400 hover:text-red-300 text-xs">삭제</button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

<div className="w-full lg:w-64 flex-shrink-0 flex flex-col gap-4">
        <div className={`rounded-xl p-4 ${card}`}>
          <h3 className="font-medium mb-3 text-sm">💰 코인 내역</h3>
          <textarea value={coinMemo} onChange={e => setCoinMemo(e.target.value)} placeholder="코인 내역을 메모하세요..." rows={8} className={`w-full rounded-lg px-3 py-2 text-sm outline-none resize-none ${input}`} />
          <button onClick={saveCoinMemo} className="mt-2 w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">저장</button>
          {coinSaved && <p className="text-green-400 text-xs mt-2 text-center">✅ 저장됐어요!</p>}
        </div>
        <div className={`rounded-xl p-4 ${card}`}>
          <h3 className="font-medium mb-3 text-sm">🎂 다가오는 생일</h3>
          <div className="space-y-2">
            {schedules.filter(s => s.color === 'green' && (s.end_date || s.date) >= today).slice(0, 5).map(s => (
              <div key={s.id} className={`flex items-start gap-2 p-2 rounded-lg ${subCard}`}><span className="text-sm">🎂</span><div><p className="text-xs font-medium">{s.title}</p><p className={`text-xs ${subText}`}>{s.date}</p>{s.memo && <p className={`text-xs ${subText}`}>📝 {s.memo}</p>}</div></div>
            ))}
            {schedules.filter(s => s.color === 'green' && (s.end_date || s.date) >= today).length === 0 && <p className={`${subText} text-xs`}>다가오는 생일이 없어요</p>}
          </div>
        </div>
      </div>
    </div>
  )
}

function GaenbanStatusBadge({ item, onStatusClick }: { item: any, onStatusClick: (id: string, status: string, done: boolean, nickname: string, long: boolean) => void }) {
  return (
    <button
      onClick={() => onStatusClick(item.id, item.status, item.done, item.nickname, false)}
      className={`text-xs px-2 py-0.5 rounded-full cursor-pointer select-none ${item.done ? 'bg-green-600/20 text-green-400' : 'bg-gray-600/20 text-gray-400'}`}>
      {item.done ? '완료' : '미완료'}
    </button>
  )
}

function SuniconStatusBadge({ item, onStatusClick }: { item: any, onStatusClick: (id: string, status: string, done: boolean, nickname: string, long: boolean) => void }) {
  return (
    <button
      onClick={() => onStatusClick(item.id, item.status, item.done, item.nickname, false)}
      className={`text-xs px-2 py-0.5 rounded-full cursor-pointer select-none ${item.done ? 'bg-green-600/20 text-green-400' : 'bg-gray-600/20 text-gray-400'}`}>
      {item.done ? '완료' : '미완료'}
    </button>
  )
}

function GaenbanTab({ darkMode, lightMode }: { darkMode: boolean, lightMode: boolean }) {
  const [items, setItems] = useState<any[]>([])
  const [groups, setGroups] = useState<{year: number, month: number}[]>([])
  const [showForm, setShowForm] = useState(false)
  const [showStatus, setShowStatus] = useState(false)
  const [showFilter, setShowFilter] = useState(false)
  const [sortAsc, setSortAsc] = useState(true)
  const [editInlineId, setEditInlineId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<any>({})
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const [showEditPopup, setShowEditPopup] = useState(false)
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null)
  const [hideCompleteGroups, setHideCompleteGroups] = useState(true)
  const [form, setForm] = useState({ year: new Date().getFullYear(), month: new Date().getMonth() + 1, day: null as number | null, nickname: '', soop_id: '', memo: '' })
  const [filterFrom, setFilterFrom] = useState('')
  const [filterTo, setFilterTo] = useState('')
  const [filterUndone, setFilterUndone] = useState(false)
  const [filterHold, setFilterHold] = useState(false)
  const [searchNick, setSearchNick] = useState('')
  const [debouncedSearchNick, setDebouncedSearchNick] = useState('')
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({})

  useEffect(() => {
    setSelectedGroup(localStorage.getItem('gaenban_selectedGroup') || null)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchNick(searchNick), 300)
    return () => clearTimeout(timer)
  }, [searchNick])

  const soopIdToNick: Record<string, string> = {}
  ;[...items].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).forEach(i => { soopIdToNick[i.soop_id] = i.nickname })
  const nickFreq: Record<string, number> = {}
  items.forEach(i => { nickFreq[i.nickname] = (nickFreq[i.nickname] || 0) + 1 })
  const allNicknames = Object.entries(nickFreq).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nick]) => nick)
  const allSoopIds: Record<string, string> = {}
  Object.entries(soopIdToNick).forEach(([id, nick]) => { allSoopIds[nick] = id })

  useEffect(() => {
    fetchItems()
    const channel = supabase.channel('gaenban-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'gaenban' }, () => fetchItems())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [sortAsc])

  const fetchItems = async () => {
    const { data } = await supabase.from('gaenban').select('*').order('year', { ascending: sortAsc }).order('month', { ascending: sortAsc }).order('day', { ascending: sortAsc, nullsFirst: false }).order('created_at', { ascending: sortAsc })
    if (data) {
      setItems(data)
      const g = Array.from(new Set(data.map((d: any) => `${d.year}-${d.month}`))).map(k => { const [y, m] = k.split('-'); return { year: Number(y), month: Number(m) } })
      setGroups(g)
      if (data.length > 0) { const last = data[0]; setForm(f => ({ ...f, year: last.year, month: last.month, day: last.day || null })) }
    }
  }

  const handleAdd = async () => {
    if (!form.nickname || !form.soop_id) return
    await supabase.from('gaenban').insert(form)
    await supabase.from('logs').insert({ action: '갠방 추가', detail: `${form.year}년 ${form.month}월 - ${form.nickname}`, created_by: sessionStorage.getItem('username') || 'streamer' })
    setForm(f => ({ ...f, nickname: '', soop_id: '', memo: '' }))
    setShowForm(false)
    fetchItems()
  }

  const handleInlineEdit = (item: any) => {
    setEditInlineId(item.id)
    setEditForm({ year: item.year, month: item.month, day: item.day || null, nickname: item.nickname, soop_id: item.soop_id, memo: item.memo || '' })
    setShowEditPopup(true)
  }

  const handleInlineSave = async (id: string) => {
    await supabase.from('gaenban').update(editForm).eq('id', id)
    await supabase.from('logs').insert({ action: '갠방 수정', detail: editForm.nickname, created_by: sessionStorage.getItem('username') || 'streamer' })
    setEditInlineId(null)
    fetchItems()
  }

  const handleDelete = async (id: string, nickname: string) => {
    await supabase.from('gaenban').delete().eq('id', id)
    await supabase.from('logs').insert({ action: '갠방 삭제', detail: nickname, created_by: sessionStorage.getItem('username') || 'streamer' })
    setDeleteConfirmId(null)
    setEditInlineId(null)
    fetchItems()
  }

  const handleStatusClick = async (id: string, currentStatus: string, done: boolean, nickname: string, long: boolean) => {
    const newDone = !done
    await supabase.from('gaenban').update({ status: 'active', done: newDone }).eq('id', id)
    setItems(prev => prev.map(i => i.id === id ? { ...i, status: 'active', done: newDone } : i))
  }

  const getGroupStatus = (year: number, month: number) => {
    const groupItems = items.filter(i => i.year === year && i.month === month)
    if (groupItems.length === 0) return '⏳ 예정'
    const done = groupItems.filter(i => i.done).length
    const total = groupItems.length
    if (done === total) return '✅ 완료'
    if (groupItems.some(i => i.status === 'hold')) return `${done}/${total}`
    return `${done}/${total}`
  }

  const scrollToItem = (id: string) => { itemRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }

  const lm = lightMode
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const subCard = lm ? 'bg-gray-50 text-gray-900' : 'bg-gray-800 text-white'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'
  const tHeader = lm ? '#e2e8f0' : '#1e293b'
  const tHeaderBorder = lm ? '3px solid #cbd5e1' : '3px solid #4b5563'
  const tEven = lm ? '#f8fafc' : '#1a2234'
  const tOdd = lm ? '#f1f5f9' : '#0d1117'
  const tDate = lm ? '#e2e8f0' : '#1e293b'
  const tBorder = lm ? '2px solid #cbd5e1' : '2px solid #4b5563'
  const tHeaderText = lm ? '#475569' : '#9ca3af'

  const filteredItems = useMemo(() => items.filter(i => {
    if (filterUndone && (i.done || i.status === 'hold')) return false
    if (filterHold && i.status !== 'hold') return false
    if (filterFrom || filterTo) {
      const itemDate = `${i.year}-${String(i.month).padStart(2, '0')}-${String(i.day || 1).padStart(2, '0')}`
      if (filterFrom && itemDate < filterFrom) return false
      if (filterTo && itemDate > filterTo) return false
    }
    return true
  }), [items, filterUndone, filterHold, filterFrom, filterTo])

  const filteredGroups = useMemo(() => groups.filter(({ year, month }) => {
    if (!filteredItems.some(i => i.year === year && i.month === month)) return false
    if (hideCompleteGroups) {
      const g = items.filter(i => i.year === year && i.month === month)
      if (g.length > 0 && g.every(i => i.done)) return false
    }
    return true
  }), [groups, filteredItems, hideCompleteGroups, items])
  const searchResults = useMemo(() => debouncedSearchNick.trim() ? items.filter(i => i.nickname.includes(debouncedSearchNick.trim()) || i.soop_id.includes(debouncedSearchNick.trim())) : [], [items, debouncedSearchNick])
  const years = useMemo(() => Array.from(new Set(filteredGroups.map(g => g.year))), [filteredGroups])

  return (
    <div className="flex flex-col gap-4">
      {showEditPopup && editInlineId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className={`${card} rounded-2xl p-6 max-w-md w-full mx-4 shadow-xl max-h-[90vh] overflow-y-auto`}>
            <h2 className="text-lg font-bold mb-4">갠방 수정</h2>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <input type="number" placeholder="년도" value={editForm.year} onChange={e => setEditForm({...editForm, year: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input type="text" placeholder="월일 4자리 (예: 0402)" maxLength={4} defaultValue={editForm.day ? `${String(editForm.month).padStart(2,'0')}${String(editForm.day).padStart(2,'0')}` : ''} onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); if (v.length === 4) { const m = Number(v.slice(0,2)); const d = Number(v.slice(2,4)); if (m >= 1 && m <= 12 && d >= 1 && d <= 31) setEditForm({...editForm, month: m, day: d}) } }} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input placeholder="닉네임" value={editForm.nickname} onChange={e => setEditForm({...editForm, nickname: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input placeholder="SOOP ID" value={editForm.soop_id} onChange={e => setEditForm({...editForm, soop_id: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <textarea placeholder="메모 (선택)" value={editForm.memo} onChange={e => setEditForm({...editForm, memo: e.target.value})} rows={3} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 resize-none ${input}`} />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { handleInlineSave(editInlineId); setShowEditPopup(false) }} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">저장</button>
              <button onClick={() => { handleDelete(editInlineId, editForm.nickname); setShowEditPopup(false) }} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-sm">삭제</button>
              <button onClick={() => { setShowEditPopup(false); setEditInlineId(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
            </div>
          </div>
        </div>
      )}
      <div className="flex justify-between items-center flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold">갠방 숙제</h2>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setShowFilter(!showFilter)} className={`px-4 py-2 rounded-lg text-sm ${showFilter ? 'bg-blue-700 text-white' : btn}`}>🔍 필터/검색</button>
          <button onClick={() => setSortAsc(!sortAsc)} className={`px-4 py-2 rounded-lg text-sm ${btn}`}>{sortAsc ? '🔼 오름차순' : '🔽 내림차순'}</button>
          <button onClick={() => setHideCompleteGroups(!hideCompleteGroups)} className={`px-4 py-2 rounded-lg text-sm ${hideCompleteGroups ? 'bg-green-700 text-white' : btn}`}>{hideCompleteGroups ? '✅ 완료 숨김' : '완료 보기'}</button>
          <button onClick={() => { setShowForm(!showForm); setForm(f => ({ ...f, nickname: '', soop_id: '', memo: '' })) }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 추가</button>
        </div>
      </div>

      {showFilter && (
        <div className="flex flex-wrap gap-4">
          <div className={`flex-1 rounded-xl p-4 ${card}`}>
            <h3 className="font-medium mb-3 text-sm">📅 기간 필터</h3>
            <div className="flex flex-col gap-2 mb-2">
              <div><p className={`text-xs ${subText} mb-1`}>시작</p><input type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div>
              <div><p className={`text-xs ${subText} mb-1`}>종료</p><input type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div>
            </div>
            <label className="flex items-center gap-2 cursor-pointer mb-2">
              <input type="checkbox" checked={filterUndone} onChange={e => { setFilterUndone(e.target.checked); if (e.target.checked) setFilterHold(false) }} className="w-4 h-4" />
              <span className="text-sm">미완료만 보기</span>
            </label>
            <button onClick={() => { setFilterFrom(''); setFilterTo(''); setFilterUndone(false) }} className={`w-full py-1.5 rounded-lg text-xs ${btn}`}>초기화</button>
          </div>
          <div className={`flex-1 rounded-xl p-4 ${card}`}>
            <h3 className="font-medium mb-3 text-sm">🔍 닉네임/아이디 검색</h3>
            <input placeholder="닉네임 또는 아이디..." value={searchNick} onChange={e => setSearchNick(e.target.value)} className={`w-full rounded-lg px-3 py-2 text-sm outline-none mb-3 ${input}`} />
            {searchNick.trim() && (
              <div>
                <p className="text-xs text-gray-400 mb-2">총 {searchResults.length}건</p>
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {searchResults.map(item => (
                    <button key={item.id} onClick={() => scrollToItem(item.id)} className={`w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-blue-600/20 transition ${subCard}`}>
                      <p className="font-medium">{item.nickname}</p>
                      <p className={subText}>{item.year}년 {item.month}월{item.day ? ` ${item.day}일` : ''} · {item.status === 'hold' ? '⏸ 보류' : item.done ? '✅ 완료' : '⏳ 미완료'}</p>
                    </button>
                  ))}
                  {searchResults.length === 0 && <p className="text-xs text-gray-400">검색 결과가 없어요</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showForm && (
        <div className={`${card} rounded-xl p-4`}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <input type="number" placeholder="년도 (예: 2026)" value={form.year} onChange={e => setForm({...form, year: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input type="text" placeholder="월일 4자리 (예: 0402)" maxLength={4} onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = v; if (v.length === 4) { const m = Number(v.slice(0, 2)); const d = Number(v.slice(2, 4)); if (m >= 1 && m <= 12 && d >= 1 && d <= 31) { setForm({...form, month: m, day: d}) } } else { setForm({...form, day: null}) } }} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input placeholder="닉네임 *" value={form.nickname} onChange={e => { const v = e.target.value; setForm({...form, nickname: v, soop_id: allSoopIds[v] || form.soop_id}) }} list="gaenban-nick-list" className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <datalist id="gaenban-nick-list">{allNicknames.map(n => <option key={n} value={n} />)}</datalist>
            <input placeholder="SOOP 아이디 *" value={form.soop_id} onChange={e => setForm({...form, soop_id: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <textarea placeholder="메모 (선택)" value={form.memo} onChange={e => setForm({...form, memo: e.target.value})} rows={2} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 resize-none ${input}`} />
          </div>
          <div className="flex gap-2">
            <button onClick={handleAdd} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">저장</button>
            <button onClick={() => setShowForm(false)} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
          </div>
        </div>
      )}

      {(() => {
        const activeKey = selectedGroup && filteredGroups.some(g => `${g.year}-${g.month}` === selectedGroup)
          ? selectedGroup
          : filteredGroups.length > 0 ? `${filteredGroups[0].year}-${filteredGroups[0].month}` : null
        return <>
          <div className="flex flex-wrap gap-2 mb-4">
            {filteredGroups.map(({ year, month }) => {
              const key = `${year}-${month}`
              const g = filteredItems.filter(i => i.year === year && i.month === month)
              const done = g.filter(i => i.done).length
              const total = g.length
              const isActive = activeKey === key
              return (
                <button key={key} onClick={() => { setSelectedGroup(key); localStorage.setItem('gaenban_selectedGroup', key) }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition ${isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : `${btn} border-transparent`}`}>
                  {year}년 {month}월
                  {total > 0 && <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : (lm ? 'bg-gray-200 text-gray-600' : 'bg-gray-700 text-gray-300')}`}>{done}/{total}</span>}
                </button>
              )
            })}
          </div>
          {filteredGroups.filter(({ year, month }) => `${year}-${month}` === activeKey).map(({ year, month }) => {
              const monthItems = filteredItems.filter(i => i.year === year && i.month === month)
              const days = Array.from(new Set(monthItems.map(i => i.day ?? null)))
              let rowIndex = 0
              const groupKey = `${year}-${month}`
              return (
                <div key={groupKey} className="mb-4">
                  <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full min-w-max text-sm border-collapse">
                      <thead>
                        <tr style={{ backgroundColor: tHeader, borderBottom: tHeaderBorder }}>
                          <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ backgroundColor: tHeader, color: tHeaderText }}>날짜</th>
                          <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>닉네임</th>
                          <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>SOOP ID</th>
                          <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>메모</th>
                          <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>상태</th>
                          <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>관리</th>
                        </tr>
                      </thead>
<tbody>
                        {days.map(day => {
                          const dayItems = monthItems.filter(i => (i.day ?? null) === day)
                          return dayItems.map((item, idx) => {
                            const isEven = rowIndex % 2 === 0
                            rowIndex++
                            const isLastInDay = idx === dayItems.length - 1
                            const bg: React.CSSProperties = { backgroundColor: isEven ? tEven : tOdd, color: lm ? '#111827' : undefined, ...(isLastInDay ? { borderBottom: tBorder } : {}) }
                            return (
                              <tr key={item.id} ref={el => { itemRefs.current[item.id] = el as HTMLDivElement }}>
                                {idx === 0 && (
                                  <td className="px-4 py-3 text-center font-medium whitespace-nowrap align-middle" rowSpan={dayItems.length} style={{ backgroundColor: tDate, color: lm ? '#334155' : '#d1d5db', fontFamily: 'Gulim, sans-serif', fontSize: '15px', borderBottom: tBorder }}>
                                    {month}/{day ?? '-'}
                                  </td>
                                )}
                                {editInlineId === item.id ? (
                                  <>
                                    <td className="px-3 py-2" style={bg}><input value={editForm.nickname} onChange={e => setEditForm({...editForm, nickname: e.target.value})} className="w-full rounded px-2 py-1 text-xs outline-none bg-gray-700 text-white" /></td>
                                    <td className="px-3 py-2" style={bg}><input value={editForm.soop_id} onChange={e => setEditForm({...editForm, soop_id: e.target.value})} className="w-full rounded px-2 py-1 text-xs outline-none bg-gray-700 text-white" /></td>
                                    <td className="px-3 py-2" style={bg}><input value={editForm.memo} onChange={e => setEditForm({...editForm, memo: e.target.value})} className="w-full rounded px-2 py-1 text-xs outline-none bg-gray-700 text-white" /></td>
                                    <td className="px-3 py-2 text-center" style={bg}><GaenbanStatusBadge item={item} onStatusClick={handleStatusClick} /></td>
                                    <td className="px-3 py-2 text-center whitespace-nowrap" style={bg}>
                                      <button onClick={() => handleInlineSave(item.id)} className="text-green-400 hover:text-green-300 text-xs mr-2">저장</button>
                                      {deleteConfirmId === item.id ? (
                                        <><span className="text-xs text-red-400 mr-1">정말요?</span><button onClick={() => handleDelete(item.id, item.nickname)} className="text-red-400 hover:text-red-300 text-xs mr-1">삭제</button><button onClick={() => setDeleteConfirmId(null)} className="text-gray-400 text-xs">취소</button></>
                                      ) : (
                                        <button onClick={() => setDeleteConfirmId(item.id)} className="text-red-400 hover:text-red-300 text-xs mr-2">삭제</button>
                                      )}
                                      <button onClick={() => setEditInlineId(null)} className="text-gray-400 hover:text-gray-300 text-xs">닫기</button>
                                    </td>
                                  </>
                                ) : (
                                  <>
                                    <td className="px-4 py-3 text-center font-medium text-sm whitespace-nowrap" style={bg}>{item.nickname}</td>
                                    <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}><span className="text-sm text-gray-400 mr-1">{item.soop_id}</span><a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">🏠</a></td>
                                    <td className="px-4 py-3 text-center text-sm text-gray-400 whitespace-nowrap" style={bg}>{item.memo || ''}</td>
                                    <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}><GaenbanStatusBadge item={item} onStatusClick={handleStatusClick} /></td>
                                    <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}><button onClick={() => handleInlineEdit(item)} className="text-blue-400 hover:text-blue-300 text-xs">수정</button></td>
                                  </>
                                )}
                              </tr>
                            )
                          })
                        })}
                      </tbody>                    </table>
                  </div>

                  <div className="md:hidden space-y-1">
                    {days.map(day => (
                      <div key={`${year}-${month}-${day}`}>
                        <p className="text-xs text-gray-500 px-2 pt-2">{month}/{day ?? '-'}</p>
                        {monthItems.filter(i => (i.day ?? null) === day).map((item, idx) => (
                          <div key={item.id} ref={el => { itemRefs.current[item.id] = el }} className={`rounded-xl p-3 mb-1 ${idx % 2 === 0 ? (lm ? 'bg-white' : 'bg-gray-900') : (lm ? 'bg-gray-50' : 'bg-gray-800')}`}>
                            {editInlineId === item.id ? (
                              <div className="space-y-2">
                                <input value={editForm.nickname} onChange={e => setEditForm({...editForm, nickname: e.target.value})} placeholder="닉네임" className="w-full rounded-lg px-3 py-2 text-sm outline-none bg-gray-700 text-white" />
                                <input value={editForm.soop_id} onChange={e => setEditForm({...editForm, soop_id: e.target.value})} placeholder="SOOP ID" className="w-full rounded-lg px-3 py-2 text-sm outline-none bg-gray-700 text-white" />
                                <input value={editForm.memo} onChange={e => setEditForm({...editForm, memo: e.target.value})} placeholder="메모" className="w-full rounded-lg px-3 py-2 text-sm outline-none bg-gray-700 text-white" />
                                <div className="flex gap-2">
                                  <button onClick={() => handleInlineSave(item.id)} className="flex-1 bg-green-600 text-white py-1.5 rounded-lg text-xs">저장</button>
                                  {deleteConfirmId === item.id ? (
                                    <><button onClick={() => handleDelete(item.id, item.nickname)} className="flex-1 bg-red-600 text-white py-1.5 rounded-lg text-xs">삭제확인</button><button onClick={() => setDeleteConfirmId(null)} className="flex-1 py-1.5 rounded-lg text-xs bg-gray-700">취소</button></>
                                  ) : (
                                    <button onClick={() => setDeleteConfirmId(item.id)} className="flex-1 bg-red-600/20 text-red-400 py-1.5 rounded-lg text-xs">삭제</button>
                                  )}
                                  <button onClick={() => setEditInlineId(null)} className="flex-1 py-1.5 rounded-lg text-xs bg-gray-700">닫기</button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between">
                                <div className="min-w-0">
                                  <p className="font-medium text-sm truncate">{item.nickname}</p>
                                  <div className="flex items-center gap-1"><p className="text-xs text-gray-400 truncate">{item.soop_id}</p><a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 flex-shrink-0">🏠</a></div>
                                  {item.memo && <p className="text-xs text-gray-400 truncate">📝 {item.memo}</p>}
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0 ml-2">
                                  <GaenbanStatusBadge item={item} onStatusClick={handleStatusClick} />
                                  <button onClick={() => handleInlineEdit(item)} className="text-blue-400 text-xs">수정</button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                  </>
                </div>
              )
          })}
        </>
      })()}
      {items.length === 0 && <p className="text-center text-gray-400 py-20">아직 추가된 항목이 없어요</p>}
    </div>
  )
}

function SuniconTab({ darkMode, lightMode, onGoToDopamine }: { darkMode: boolean, lightMode: boolean, onGoToDopamine?: (key: string) => void }) {
  const [items, setItems] = useState<any[]>([])
  const [seasons, setSeasons] = useState<{season: string, round: number}[]>([])
  const [roundMemos, setRoundMemos] = useState<Record<string, string>>({})
  const [editingMemo, setEditingMemo] = useState<string | null>(null)
  const [memoInput, setMemoInput] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [showSeasonForm, setShowSeasonForm] = useState(false)
  const [showStatus, setShowStatus] = useState(false)
  const [showFilter, setShowFilter] = useState(false)
  const [sortAsc, setSortAsc] = useState(true)
  const [seasonList, setSeasonList] = useState<string[]>([])
  const [editInlineId, setEditInlineId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<any>({})
  const [showEditPopup, setShowEditPopup] = useState(false)
  const [newSeason, setNewSeason] = useState('')
  const [newRound, setNewRound] = useState(1)
  const [filterSeason, setFilterSeason] = useState('')
  const [filterRound, setFilterRound] = useState('')
  const [filterUndone, setFilterUndone] = useState(false)
  const [filterHold, setFilterHold] = useState(false)
  const [selectedRound, setSelectedRound] = useState<string | null>(null)
  const [searchNick, setSearchNick] = useState('')
  const [debouncedSearchNick, setDebouncedSearchNick] = useState('')
  const [activeSubTab, setActiveSubTab] = useState<'sunicon' | 'dopamine'>('sunicon')
  const [dopItems, setDopItems] = useState<any[]>([])
  const [hideDoneRounds, setHideDoneRounds] = useState(true)

  useEffect(() => {
    setSelectedRound(localStorage.getItem('sunicon_selectedRound') || null)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchNick(searchNick), 300)
    return () => clearTimeout(timer)
  }, [searchNick])

  const [form, setForm] = useState({ season: '', round: 1, nickname: '', soop_id: '', play_count: 0, promise_play_count: 0, bangsel_detail: '', yeokfan_detail: '', memo: '' })
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({})

  const nickFreq: Record<string, number> = {}
  items.forEach(i => { nickFreq[i.nickname] = (nickFreq[i.nickname] || 0) + 1 })
  const soopIdToNick: Record<string, string> = {}
  ;[...items].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).forEach(i => { soopIdToNick[i.soop_id] = i.nickname })
  const allNicknames = Object.entries(nickFreq).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nick]) => nick)
  const allSoopIds: Record<string, string> = {}
  Object.entries(soopIdToNick).forEach(([id, nick]) => { allSoopIds[nick] = id })

  useEffect(() => {
    fetchItems()
    fetchRoundMemos()
    fetchDopItems()
    const channel = supabase.channel('sunicon-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sunicon' }, () => fetchItems())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sunicon_rounds' }, () => fetchRoundMemos())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [sortAsc])

  const fetchDopItems = async () => {
    const { data } = await supabase.from('dopamine').select('sunicon_season, sunicon_round, id, status')
    if (data) setDopItems(data)
  }

  const fetchRoundMemos = async () => {
    const { data } = await supabase.from('sunicon_rounds').select('*')
    if (data) { const m: Record<string, string> = {}; data.forEach((r: any) => { m[`${r.season}-${r.round}`] = r.memo || '' }); setRoundMemos(m) }
  }

  const fetchItems = async () => {
    const { data } = await supabase.from('sunicon').select('*').order('season', { ascending: sortAsc }).order('round', { ascending: sortAsc }).order('play_count', { ascending: true }).order('created_at', { ascending: sortAsc })
    if (data) {
      setItems(data)
      const g = Array.from(new Set(data.map((d: any) => `${d.season}-${d.round}`))).map(k => { const parts = k.split('-'); const round = Number(parts.pop()); const season = parts.join('-'); return { season, round } })
      setSeasons(g)
      const sl = Array.from(new Set(data.map((d: any) => d.season))) as string[]
      setSeasonList(sl)
      if (sl.length > 0 && !form.season) setForm(f => ({...f, season: sl[sl.length-1]}))
    }
  }

  const handleAddSeason = () => {
    if (!newSeason) return
    setSeasonList(prev => [...new Set([...prev, newSeason])])
    setForm(f => ({...f, season: newSeason, round: newRound}))
    setShowSeasonForm(false)
  }

  const handleAdd = async () => {
    if (!form.nickname || !form.soop_id || !form.season) return
    const isGongyakX = form.bangsel_detail === '공약X'
    const done = isGongyakX || (!form.bangsel_detail && !form.yeokfan_detail)
    const bangsel_done = isGongyakX ? true : undefined
    const existing = await supabase.from('sunicon_rounds').select('id').eq('season', form.season).eq('round', form.round).limit(1)
    if (!existing.data || existing.data.length === 0) {
      await supabase.from('sunicon_rounds').insert({ season: form.season, round: form.round, memo: '' })
    }
    await supabase.from('sunicon').insert({ ...form, done, ...(bangsel_done !== undefined ? { bangsel_done } : {}) })
    await supabase.from('logs').insert({ action: '수니콘 추가', detail: `${form.season} ${form.round}회 - ${form.nickname}`, created_by: sessionStorage.getItem('username') || 'unknown' })
    setForm(f => ({...f, nickname: '', soop_id: '', bangsel_detail: '', yeokfan_detail: '', play_count: 0, promise_play_count: 0, memo: ''}))
    setShowForm(false); fetchItems()
  }

  const handleInlineEdit = async (item: any) => {
    setEditInlineId(item.id)
    const { data: promiseData } = await supabase
      .from('sunicon_promise')
      .select('play_count, kind')
      .eq('season', item.season)
      .eq('round', item.round)
      .eq('soop_id', item.soop_id)
    const autoPromisePlay = promiseData ? promiseData.filter(p => p.kind && p.kind !== '').reduce((acc, p) => acc + (p.play_count || 0), 0) : 0
    setEditForm({ season: item.season, round: item.round, nickname: item.nickname, soop_id: item.soop_id, play_count: item.play_count || 0, promise_play_count: autoPromisePlay || item.promise_play_count || 0, bangsel_detail: item.bangsel_detail || '', yeokfan_detail: item.yeokfan_detail || '', memo: item.memo || '' })
    setShowEditPopup(true)
  }

  const handleInlineSave = async (id: string) => {
    const isGongyakX = editForm.bangsel_detail === '공약X'
    const done = isGongyakX || (!editForm.bangsel_detail && !editForm.yeokfan_detail) || ((!editForm.bangsel_detail || editForm.bangsel_done) && (!editForm.yeokfan_detail || editForm.yeokfan_done))
    const extra = isGongyakX ? { bangsel_done: true, done: true } : { done }
    await supabase.from('sunicon').update({ ...editForm, ...extra }).eq('id', id)
    setEditInlineId(null); fetchItems()
  }

  const handleCheck = async (id: string, field: string, value: boolean, nickname: string) => {
    await supabase.from('sunicon').update({ [field]: value }).eq('id', id)
    const item = items.find(i => i.id === id)
    const updated = { ...item, [field]: value }
    const done = (!updated.bangsel_detail || updated.bangsel_done) && (!updated.yeokfan_detail || updated.yeokfan_done)
    await supabase.from('sunicon').update({ done }).eq('id', id)
    setItems(prev => prev.map(i => i.id === id ? { ...i, [field]: value, done } : i))
  }

  const handleDelete = async (id: string, nickname: string) => {
    if (!confirm(`${nickname}을(를) 삭제할까요?`)) return
    await supabase.from('sunicon').delete().eq('id', id); fetchItems()
  }

  const handleSaveMemo = async (season: string, round: number) => {
    const existing = await supabase.from('sunicon_rounds').select('id').eq('season', season).eq('round', round).limit(1)
    if (existing.data && existing.data.length > 0) { await supabase.from('sunicon_rounds').update({ memo: memoInput }).eq('season', season).eq('round', round) }
    else { await supabase.from('sunicon_rounds').insert({ season, round, memo: memoInput }) }
    setRoundMemos(prev => ({...prev, [`${season}-${round}`]: memoInput})); setEditingMemo(null); setMemoInput('')
  }

  const handleStatusClick = async (id: string, currentStatus: string, done: boolean, nickname: string, long: boolean) => {
    const newDone = !done
    await supabase.from('sunicon').update({ status: 'active', done: newDone }).eq('id', id)
    setItems(prev => prev.map(i => i.id === id ? { ...i, status: 'active', done: newDone } : i))
  }

  const getGroupStatus = (season: string, round: number) => {
    const g = items.filter(i => i.season === season && i.round === round)
    if (g.length === 0) return '⏳ 예정'
    const done = g.filter(i => i.done).length
    const total = g.length
    if (done === total) return '✅ 완료'
    if (g.some(i => i.status === 'hold')) return `${done}/${total}`
    return `${done}/${total}`
  }

  const getMVP = (season: string, round: number) => {
    const g = items.filter(i => i.season === season && i.round === round && i.play_count > 0)
    if (g.length === 0) return []
    const max = Math.max(...g.map(i => i.play_count))
    return g.filter(i => i.play_count === max).map(i => i.id)
  }

  const scrollToItem = (id: string) => { itemRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }

  const lm = lightMode

  const filteredItems = useMemo(() => items.filter(i => {
    if (filterUndone && (i.done || i.status === 'hold')) return false
    if (filterHold && i.status !== 'hold') return false
    if (filterSeason && i.season !== filterSeason) return false
    if (filterRound && i.round !== Number(filterRound)) return false
    return true
  }), [items, filterUndone, filterHold, filterSeason, filterRound])

  const filteredSeasons = useMemo(() => seasons.filter(({ season, round }) => filteredItems.some(i => i.season === season && i.round === round)), [seasons, filteredItems])
  const searchResults = useMemo(() => debouncedSearchNick.trim() ? items.filter(i => i.nickname.includes(debouncedSearchNick.trim()) || i.soop_id.includes(debouncedSearchNick.trim())) : [], [items, debouncedSearchNick])
  const filteredRounds = useMemo(() => filterSeason ? Array.from(new Set(seasons.filter(s => s.season === filterSeason).map(s => s.round))).sort() : Array.from(new Set(seasons.map(s => s.round))).sort(), [seasons, filterSeason])
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const subCard = lm ? 'bg-gray-50 text-gray-900' : 'bg-gray-800 text-white'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'
  const tHeader = lm ? '#e2e8f0' : '#1e293b'
  const tHeaderBorder = lm ? '3px solid #cbd5e1' : '3px solid #4b5563'
  const tEven = lm ? '#f8fafc' : '#1a2234'
  const tOdd = lm ? '#f1f5f9' : '#0d1117'
  const tDate = lm ? '#e2e8f0' : '#1e293b'
  const tBorder = lm ? '2px solid #cbd5e1' : '2px solid #4b5563'
  const tHeaderText = lm ? '#475569' : '#9ca3af'

  return (
    <div className="flex flex-col gap-4">
      <>
      <div className="flex justify-between items-center flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold">수니콘 숙제</h2>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setShowFilter(!showFilter)} className={`px-4 py-2 rounded-lg text-sm ${showFilter ? 'bg-blue-700 text-white' : btn}`}>🔍 필터/검색</button>
          <button onClick={() => setSortAsc(!sortAsc)} className={`px-4 py-2 rounded-lg text-sm ${btn}`}>{sortAsc ? '🔼 오름차순' : '🔽 내림차순'}</button>
          <button onClick={() => setHideDoneRounds(!hideDoneRounds)} className={`px-4 py-2 rounded-lg text-sm ${hideDoneRounds ? 'bg-green-700 text-white' : btn}`}>{hideDoneRounds ? '✅ 완료 숨김' : '완료 보기'}</button>
          <button onClick={() => setShowForm(!showForm)} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 추가</button>
        </div>
      </div>

      {showFilter && (
        <div className="flex flex-wrap gap-4">
          <div className={`flex-1 rounded-xl p-4 ${card}`}>
            <h3 className="font-medium mb-3 text-sm">🎮 시즌/회차 필터</h3>
            <div className="flex flex-col gap-2 mb-2">
              <select value={filterSeason} onChange={e => { setFilterSeason(e.target.value); setFilterRound('') }} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">전체 시즌</option>
                {seasonList.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={filterRound} onChange={e => setFilterRound(e.target.value)} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">전체 회차</option>
                {filteredRounds.map(r => <option key={r} value={r}>{r}회</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 cursor-pointer mb-2"><input type="checkbox" checked={filterUndone} onChange={e => { setFilterUndone(e.target.checked); if (e.target.checked) setFilterHold(false) }} className="w-4 h-4" /><span className="text-sm">미완료만 보기</span></label>
            <button onClick={() => { setFilterSeason(''); setFilterRound(''); setFilterUndone(false) }} className={`w-full py-1.5 rounded-lg text-xs ${btn}`}>초기화</button>
          </div>
          <div className={`flex-1 rounded-xl p-4 ${card}`}>
            <h3 className="font-medium mb-3 text-sm">🔍 닉네임/아이디 검색</h3>
            <input placeholder="닉네임 또는 아이디..." value={searchNick} onChange={e => setSearchNick(e.target.value)} className={`w-full rounded-lg px-3 py-2 text-sm outline-none mb-3 ${input}`} />
            {searchNick.trim() && (
              <div>
                <p className="text-xs text-gray-400 mb-2">총 {searchResults.length}건</p>
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {searchResults.map(item => (
                    <button key={item.id} onClick={() => scrollToItem(item.id)} className={`w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-blue-600/20 transition ${subCard}`}>
                      <p className="font-medium">{item.nickname}</p>
                      <p className={subText}>{item.season} {item.round}회 · {item.status === 'hold' ? '⏸ 보류' : item.done ? '✅ 완료' : '⏳ 미완료'}</p>
                    </button>
                  ))}
                  {searchResults.length === 0 && <p className="text-xs text-gray-400">검색 결과가 없어요</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showEditPopup && editInlineId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className={`${card} rounded-2xl p-6 max-w-md w-full mx-4 shadow-xl max-h-[90vh] overflow-y-auto`}>
            <h2 className="text-lg font-bold mb-4">수니콘 수정</h2>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <input placeholder="닉네임" value={editForm.nickname} onChange={e => setEditForm({...editForm, nickname: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input placeholder="SOOP ID" value={editForm.soop_id} onChange={e => setEditForm({...editForm, soop_id: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input type="number" placeholder="플 갯수" value={editForm.play_count || ''} onChange={e => setEditForm({...editForm, play_count: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <div className="relative">
                <input type="number" placeholder="약속플 갯수" value={editForm.promise_play_count || ''} onChange={e => setEditForm({...editForm, promise_play_count: Number(e.target.value)})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
                <span className={`absolute right-2 top-2 text-xs ${lm ? 'text-blue-500' : 'text-blue-400'}`}>자동</span>
              </div>
              <select value={editForm.bangsel_detail} onChange={e => setEditForm({...editForm, bangsel_detail: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">방셀 선택</option>
                <option value="공약X">공약X</option>
                <option value="방셀핀볼">방셀핀볼</option>
                <option value="공통약방">공통약방</option>
                <option value="약방">약방</option>
                <option value="움방">움방</option>
                <option value="정방">정방</option>
                <option value="정방+인생네컷">정방+인생네컷</option>
              </select>
              <input placeholder="역팬 상세내용" value={editForm.yeokfan_detail} onChange={e => setEditForm({...editForm, yeokfan_detail: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <textarea placeholder="메모 (선택)" value={editForm.memo} onChange={e => setEditForm({...editForm, memo: e.target.value})} rows={3} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 resize-none ${input}`} />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { handleInlineSave(editInlineId); setShowEditPopup(false) }} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">저장</button>
              <button onClick={() => { handleDelete(editInlineId, editForm.nickname); setShowEditPopup(false) }} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-sm">삭제</button>
              <button onClick={() => { setShowEditPopup(false); setEditInlineId(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
            </div>
          </div>
        </div>
      )}

      {showSeasonForm && (
        <div className={`${card} rounded-xl p-4`}>
          <p className="text-sm font-medium mb-3">새 시즌/회차 추가</p>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <input placeholder="시즌 (예: S26)" value={newSeason} onChange={e => setNewSeason(e.target.value)} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input type="number" placeholder="회차" value={newRound} onChange={e => setNewRound(Number(e.target.value))} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
          </div>
          <div className="flex gap-2">
            <button onClick={handleAddSeason} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">추가</button>
            <button onClick={() => setShowSeasonForm(false)} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
          </div>
        </div>
      )}

      {showForm && (
        <div className={`${card} rounded-xl p-4`}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <input placeholder="시즌 (예: S26)" value={form.season} onChange={e => setForm({...form, season: e.target.value})} list="sunicon-season-list" className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <datalist id="sunicon-season-list">{seasonList.map(s => <option key={s} value={s} />)}</datalist>
            <input type="number" placeholder="회차" value={form.round} onChange={e => setForm({...form, round: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input placeholder="닉네임 *" value={form.nickname} onChange={async e => {
              const v = e.target.value
              const soop_id = allSoopIds[v] || form.soop_id
              let autoPromise = 0
              if (soop_id && form.season && form.round) {
                const { data } = await supabase.from('sunicon_promise').select('play_count, kind').eq('season', form.season).eq('round', form.round).eq('soop_id', soop_id)
                autoPromise = data ? data.filter(p => p.kind && p.kind.trim() !== '').reduce((acc, p) => acc + (p.play_count || 0), 0) : 0
              }
              setForm(f => ({...f, nickname: v, soop_id, promise_play_count: autoPromise || f.promise_play_count}))
            }} list="sunicon-nick-list" className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <datalist id="sunicon-nick-list">{allNicknames.map(n => <option key={n} value={n} />)}</datalist>
            <input placeholder="SOOP 아이디 *" value={form.soop_id} onChange={async e => {
              const soop_id = e.target.value
              let autoPromise = 0
              if (soop_id && form.season && form.round) {
                const { data } = await supabase.from('sunicon_promise').select('play_count, kind').eq('season', form.season).eq('round', form.round).eq('soop_id', soop_id)
                autoPromise = data ? data.filter(p => p.kind && p.kind.trim() !== '').reduce((acc, p) => acc + (p.play_count || 0), 0) : 0
              }
              setForm(f => ({...f, soop_id, promise_play_count: autoPromise || f.promise_play_count}))
            }} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input type="number" placeholder="플 갯수 (선택)" value={form.play_count || ''} onChange={e => setForm({...form, play_count: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input type="number" placeholder="약속플 갯수 (선택)" value={form.promise_play_count || ''} onChange={e => setForm({...form, promise_play_count: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <select value={form.bangsel_detail} onChange={e => setForm({...form, bangsel_detail: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
              <option value="">방셀 선택 (선택)</option>
              <option value="공약X">공약X</option>
              <option value="방셀핀볼">방셀핀볼</option>
              <option value="공통약방">공통약방</option>
              <option value="약방">약방</option>
              <option value="움방">움방</option>
              <option value="정방">정방</option>
              <option value="정방+인생네컷">정방+인생네컷</option>
            </select>
            <input placeholder="역팬 상세내용" value={form.yeokfan_detail} onChange={e => setForm({...form, yeokfan_detail: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input placeholder="메모 (선택)" value={form.memo} onChange={e => setForm({...form, memo: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 ${input}`} />
          </div>
          <div className="flex gap-2">
            <button onClick={handleAdd} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">저장</button>
            <button onClick={() => setShowForm(false)} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
          </div>
        </div>
      )}

      {(() => {
        const visibleSeasons = filteredSeasons.filter(({ season, round }) => {
          if (!hideDoneRounds) return true
          const g = items.filter(i => i.season === season && i.round === round)
          return g.length === 0 || g.some(i => !i.done)
        })
        const activeKey = selectedRound && visibleSeasons.some(s => `${s.season}-${s.round}` === selectedRound)
          ? selectedRound
          : visibleSeasons.length > 0 ? `${visibleSeasons[0].season}-${visibleSeasons[0].round}` : null
        return <>
          <div className="flex flex-wrap gap-2 mb-4">
            {visibleSeasons.map(({ season, round }) => {
              const key = `${season}-${round}`
              const g = items.filter(i => i.season === season && i.round === round)
              const done = g.filter(i => i.done).length
              const total = g.length
              const isActive = activeKey === key
              return (
                <button key={key} onClick={() => { setSelectedRound(key); localStorage.setItem('sunicon_selectedRound', key) }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition ${isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : `${btn} border-transparent`}`}>
                  {season} {round}회
                  {total > 0 && <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : (lm ? 'bg-gray-200 text-gray-600' : 'bg-gray-700 text-gray-300')}`}>{done}/{total}</span>}
                  {total === 0 && <span onClick={async e => {
                    e.stopPropagation()
                    if (!confirm(`${season} ${round}회를 삭제할까요?`)) return
                    await supabase.from('sunicon_rounds').delete().eq('season', season).eq('round', round)
                    fetchItems()
                  }} className="text-xs text-red-400 hover:text-red-300 ml-1">✕</span>}
                </button>
              )
            })}
          </div>
          {visibleSeasons.filter(({ season, round }) => `${season}-${round}` === activeKey).map(({ season, round }) => {
            const mvpIds = getMVP(season, round)
           const totalPlay = filteredItems
  .filter(i => i.season === season && i.round === round)
  .reduce((acc, i) => acc + (i.play_count || 0), 0)

const totalYeokfan = filteredItems
  .filter(i => i.season === season && i.round === round)
  .reduce((acc, i) => acc + (Number(i.yeokfan_detail) || 0), 0)
            const roundItems = filteredItems.filter(i => i.season === season && i.round === round)
            return (
              <div key={`${season}-${round}`} className="mb-6">
                <div className="mb-3 px-1 flex items-center gap-3">
              <div className="flex-1">
                {editingMemo === `${season}-${round}` ? (
                  <div className="flex gap-2">
                    <input value={memoInput} onChange={e => setMemoInput(e.target.value)} placeholder="회차 메모 입력..." className="flex-1 rounded-lg px-3 py-1.5 text-xs outline-none bg-gray-800 text-white" />
                    <button onClick={() => handleSaveMemo(season, round)} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs">저장</button>
                    <button onClick={() => { setEditingMemo(null); setMemoInput('') }} className="px-3 py-1.5 rounded-lg text-xs bg-gray-800">취소</button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className={`text-sm font-bold ${lm ? 'text-gray-900' : 'text-gray-300'}`}>{roundMemos[`${season}-${round}`] || ''}</span>
                    <button onClick={() => { setEditingMemo(`${season}-${round}`); setMemoInput(roundMemos[`${season}-${round}`] || '') }} className="text-xs text-gray-600 hover:text-gray-400">✏️</button>
                  </div>
                )}
              </div>
              <div className="flex gap-3">
  <span className={`text-sm font-bold ${lm ? 'text-gray-800' : 'text-white'}`}>
    총 기여도: {totalPlay}
  </span>

  <span className="text-sm font-bold text-pink-500">
    총 역팬: {totalYeokfan}
  </span>
</div>
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr style={{ backgroundColor: tHeader, borderBottom: tHeaderBorder }}>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>닉네임</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>SOOP ID</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>플</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>약속플</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>방셀</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>역팬</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>메모</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>상태</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>관리</th>
                  </tr>
                </thead>
                <tbody>
                  {roundItems.map((item, idx) => {
                    const isMVP = mvpIds.includes(item.id) && item.play_count > 0
                    const goodsList = item.goods_detail ? item.goods_detail.split(',').filter(Boolean) : []
                    const isGongyakX = item.bangsel_detail === '공약X'
                    const rowBg = isGongyakX ? (lm ? '#fff7ed' : '#431407') : idx % 2 === 0 ? tEven : tOdd
                    const rowColor = lm ? '#111827' : undefined
                    return (
                      <tr key={item.id} ref={el => { itemRefs.current[item.id] = el }}>
                        {(
                          <>
                            <td className="px-4 py-3 text-center font-medium text-sm whitespace-nowrap" style={{ backgroundColor: rowBg, color: rowColor }}>{isMVP && <span className="text-xs bg-yellow-500/20 text-yellow-400 px-1 py-0.5 rounded mr-1">MVP</span>}{item.nickname}</td>
                            <td className="px-4 py-3 text-center whitespace-nowrap" style={{ backgroundColor: rowBg }}><span className={`text-sm ${subText} mr-1`}>{item.soop_id}</span><a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">🏠</a></td>
                            <td className={`px-4 py-3 text-center text-sm ${subText} whitespace-nowrap`} style={{ backgroundColor: rowBg }}>{item.play_count > 0 ? `${item.play_count}` : ''}</td>
                            <td className={`px-4 py-3 text-center text-sm ${subText} whitespace-nowrap`} style={{ backgroundColor: rowBg }}>{item.promise_play_count > 0 ? `${item.promise_play_count}` : ''}</td>
                            <td className="px-4 py-3 text-center whitespace-nowrap" style={{ backgroundColor: rowBg }}>{item.bangsel_detail ? <label className="flex items-center justify-center gap-1 cursor-pointer"><input type="checkbox" checked={item.bangsel_done} onChange={e => handleCheck(item.id, 'bangsel_done', e.target.checked, item.nickname)} className="w-3 h-3" /><span className={`text-sm ${isGongyakX ? 'text-orange-400 font-medium' : ''}`}>{item.bangsel_detail}</span></label> : <span></span>}</td>
                            <td className="px-4 py-3 text-center whitespace-nowrap" style={{ backgroundColor: rowBg }}>{item.yeokfan_detail ? <label className="flex items-center justify-center gap-1 cursor-pointer"><input type="checkbox" checked={item.yeokfan_done} onChange={e => handleCheck(item.id, 'yeokfan_done', e.target.checked, item.nickname)} className="w-3 h-3" /><span className="text-sm">{item.yeokfan_detail}개</span></label> : <span></span>}</td>
                            <td className={`px-4 py-3 text-center text-sm ${subText} max-w-[200px]`} style={{ backgroundColor: rowBg }}><span className="whitespace-pre-wrap break-words">{item.memo || ''}</span></td>
                            <td className="px-4 py-3 text-center whitespace-nowrap" style={{ backgroundColor: rowBg }}><SuniconStatusBadge item={item} onStatusClick={handleStatusClick} /></td>
                            <td className="px-4 py-3 text-center whitespace-nowrap" style={{ backgroundColor: rowBg }}><button onClick={() => handleInlineEdit(item)} className="text-blue-400 hover:text-blue-300 text-sm">수정</button></td>
                          </>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-1">
              {roundItems.map((item, idx) => {
                const isMVP = mvpIds.includes(item.id) && item.play_count > 0
                const goodsList = item.goods_detail ? item.goods_detail.split(',').filter(Boolean) : []
                return (
                  <div key={item.id} ref={el => { itemRefs.current[item.id] = el }} className={`rounded-xl p-3 ${item.bangsel_detail === '공약X' ? (lm ? 'bg-orange-50' : 'bg-orange-950/30') : idx % 2 === 0 ? (lm ? 'bg-white' : 'bg-gray-900') : (lm ? 'bg-gray-50' : 'bg-gray-800')}`}>
                    <div>
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            {isMVP && <span className="text-xs bg-yellow-500/20 text-yellow-400 px-1 py-0.5 rounded">MVP</span>}
                            <span className="font-medium text-sm">{item.nickname}</span>
                            <span className="text-xs text-gray-400">{item.soop_id}</span>
                            <a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400">🏠</a>
                          </div>
                          <div className="flex items-center gap-2"><SuniconStatusBadge item={item} onStatusClick={handleStatusClick} /><button onClick={() => handleInlineEdit(item)} className="text-blue-400 text-xs">수정</button></div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {item.play_count > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-700 text-gray-300">🎮 플 {item.play_count}</span>}
                          {item.promise_play_count > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-700 text-gray-300">🤝 약속플 {item.promise_play_count}</span>}
                          {item.bangsel_detail && <label className={`flex items-center gap-1 cursor-pointer px-1.5 py-0.5 rounded ${item.bangsel_detail === '공약X' ? (lm ? 'bg-orange-100 text-orange-600' : 'bg-orange-900/30 text-orange-400') : ''}`}><input type="checkbox" checked={item.bangsel_done} onChange={e => handleCheck(item.id, 'bangsel_done', e.target.checked, item.nickname)} className="w-3 h-3" /><span className="text-xs">{item.bangsel_detail}</span></label>}
                          {item.yeokfan_detail && <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={item.yeokfan_done} onChange={e => handleCheck(item.id, 'yeokfan_done', e.target.checked, item.nickname)} className="w-3 h-3" /><span className="text-xs">{item.yeokfan_detail}개</span></label>}
                          {item.memo && <span className="text-xs text-gray-400">📝 {item.memo}</span>}
                        </div>
                      </div>
                    </div>
                  )
                })}
            </div>
          {(() => {
            const roundDop = dopItems.filter(d => d.sunicon_season === season && d.sunicon_round === round)
            if (roundDop.length === 0) return null
            const allDone = roundDop.every(d => d.status === 'complete')
            const dopKey = `${season}-${round}`
            return (
              <div className="mt-2 flex justify-end">
                <button
                  onClick={() => {
                    if (onGoToDopamine) onGoToDopamine(dopKey)
                  }}
                  className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg transition ${allDone ? 'bg-green-600/20 text-green-400 hover:bg-green-600/30' : 'bg-purple-600/20 text-purple-400 hover:bg-purple-600/30'}`}
                >
                  {allDone ? '🧪 이 회차 도파민 숙제 완료 ✅' : '🧪 이 회차 도파민 숙제 보러가기 →'}
                </button>
              </div>
            )
          })()}
            </div>
          )
        })}
        </>
      })()}
    {items.length === 0 && <p className="text-center text-gray-400 py-20">아직 추가된 항목이 없어요</p>}
    </>
    </div>
  )
}

function PromisePlaySection({ darkMode, lightMode }: { darkMode: boolean, lightMode: boolean }) {
  const [items, setItems] = useState<any[]>([])
  const [rounds, setRounds] = useState<any[]>([])
  const [seasonList, setSeasonList] = useState<string[]>([])
  const [showPopup, setShowPopup] = useState(false)
  const [showRoundPopup, setShowRoundPopup] = useState(false)
  const [showFilter, setShowFilter] = useState(false)
  const [editItem, setEditItem] = useState<any>(null)
  const [newSeason, setNewSeason] = useState('')
  const [newRound, setNewRound] = useState(1)
  const [filterSeason, setFilterSeason] = useState('')
  const [filterRound, setFilterRound] = useState('')
  const [filterUndone, setFilterUndone] = useState(false)
  const [searchNick, setSearchNick] = useState('')
  const [searchRoundForSum, setSearchRoundForSum] = useState('')
  const [debouncedSearchNick, setDebouncedSearchNick] = useState('')
  const [sortAsc, setSortAsc] = useState(true)
  const [selectedRound, setSelectedRound] = useState<string | null>(null)
  const [showBlacklist, setShowBlacklist] = useState(false)

  useEffect(() => {
    setSelectedRound(localStorage.getItem('promise_selectedRound') || null)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearchNick(searchNick), 300)
    return () => clearTimeout(timer)
  }, [searchNick])
  const [form, setForm] = useState({ season: '', round: 1, nickname: '', soop_id: '', date: '', play_count: 0, kind: '', content: '', piggybank: true, blacklist: 'none' })
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({})

  const kindOptions = ['사다리', '핀볼', '대포', '제비뽑기', '덕레이스', '가위바위보', '윷놀이', '미션', '기타']

  // 닉네임→SOOP ID 자동완성용
  // 아이디 기준 최신 닉네임 (오름차순 정렬 후 덮어쓰기 = 마지막 닉네임 남음)
  const soopIdToNick: Record<string, string> = {}
  ;[...items].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).forEach(i => { soopIdToNick[i.soop_id] = i.nickname })
  // 닉네임→아이디
  const allSoopIds: Record<string, string> = {}
  Object.entries(soopIdToNick).forEach(([id, nick]) => { allSoopIds[nick] = id })
  // 아이디 기준 등록 횟수 (닉네임이 바뀌어도 같은 아이디면 같은 사람)
  const soopIdFreq: Record<string, number> = {}
  items.forEach(i => { soopIdFreq[i.soop_id] = (soopIdFreq[i.soop_id] || 0) + 1 })
  // 빈도 높은 순으로 최대 5개, 최신 닉네임으로 표시
  const allNicknames = Object.entries(soopIdFreq).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id]) => soopIdToNick[id]).filter(Boolean)

  // 마지막 등록 날짜
  const lastDate = items.length > 0 ? [...items].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0].date || '' : ''

  useEffect(() => {
    fetchAll()
    const channel = supabase.channel('promise-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sunicon_promise' }, () => fetchAll())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  const fetchAll = async () => {
    const { data: iData } = await supabase.from('sunicon_promise').select('*').order('season').order('round').order('date', { nullsFirst: false }).order('created_at')
    const { data: rData } = await supabase.from('promise_rounds').select('*').order('season').order('round')
    if (iData) setItems(iData)
    if (rData) {
      setRounds(rData)
      const sl = Array.from(new Set(rData.map((d: any) => d.season))) as string[]
      setSeasonList(sl)
      if (sl.length > 0 && !form.season) setForm(f => ({...f, season: sl[sl.length-1]}))
    }
  }

  const handleAddRound = async () => {
    if (!newSeason) return
    await supabase.from('promise_rounds').insert({ season: newSeason, round: newRound })
    setShowRoundPopup(false)
    fetchAll()
  }

  const handleAdd = async () => {
    if (!form.nickname || !form.soop_id || !form.season) return
    const submitForm = { ...form, date: form.date || lastDate }
    if (!editItem) {
      const existing = await supabase.from('promise_rounds').select('id').eq('season', form.season).eq('round', form.round).limit(1)
      if (!existing.data || existing.data.length === 0) {
        await supabase.from('promise_rounds').insert({ season: form.season, round: form.round })
      }
    }
    if (editItem) {
      await supabase.from('sunicon_promise').update(submitForm).eq('id', editItem.id)
    } else {
      await supabase.from('sunicon_promise').insert(submitForm)
    }
    setForm(f => ({...f, nickname: '', soop_id: '', date: lastDate, play_count: 0, kind: '', content: '', piggybank: true, blacklist: 'none'}))
    setEditItem(null)
    setShowPopup(false)
    fetchAll()
  }

  const handleEdit = (item: any) => {
    setEditItem(item)
    setForm({ season: item.season, round: item.round, nickname: item.nickname, soop_id: item.soop_id, date: item.date || '', play_count: item.play_count || 0, kind: item.kind || '', content: item.content || '', piggybank: item.piggybank ?? true, blacklist: item.blacklist || 'none' })
    setShowPopup(true)
  }

  const handleDelete = async (id: string, nickname: string) => {
    if (!confirm(`${nickname}을(를) 삭제할까요?`)) return
    await supabase.from('sunicon_promise').delete().eq('id', id)
    fetchAll()
  }

  const scrollToItem = (id: string) => { itemRefs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }

  const blacklistLabel: Record<string, string> = { none: '없음', personal: '개인사정', warning: '경고', black: '블랙' }
  const blacklistBadge: Record<string, string> = { none: '', personal: 'bg-yellow-500/20 text-yellow-400', warning: 'bg-orange-500/20 text-orange-400', black: 'bg-red-500/20 text-red-400' }

  // 필터: 시즌+회차 둘 다 적용
  const lm = lightMode

  const filteredItems = useMemo(() => items.filter(i => {
    if (filterUndone && i.done) return false
    if (filterSeason && i.season !== filterSeason) return false
    if (filterRound && i.round !== Number(filterRound)) return false
    return true
  }), [items, filterUndone, filterSeason, filterRound])

  const searchResults = useMemo(() => debouncedSearchNick.trim() ? items.filter(i => {
    const matchNick = i.nickname.includes(debouncedSearchNick.trim()) || i.soop_id.includes(debouncedSearchNick.trim())
    if (!matchNick) return false
    if (searchRoundForSum && i.round !== Number(searchRoundForSum)) return false
    return true
  }) : [], [items, debouncedSearchNick, searchRoundForSum])
  const searchTotalPlay = useMemo(() => searchResults.reduce((acc, i) => acc + (i.play_count || 0), 0), [searchResults])

  const displayRounds = useMemo(() => rounds.filter(r => {
    if (filterSeason && r.season !== filterSeason) return false
    if (filterRound && r.round !== Number(filterRound)) return false
    return true
  }), [rounds, filterSeason, filterRound])

  const sortedRounds = useMemo(() => [...displayRounds].sort((a, b) => {
    const diff = a.round - b.round
    return sortAsc ? diff : -diff
  }), [displayRounds, sortAsc])
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const subCard = lm ? 'bg-gray-50 text-gray-900' : 'bg-gray-800 text-white'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'
  const tHeader = lm ? '#e2e8f0' : '#1e293b'
  const tHeaderBorder = lm ? '3px solid #cbd5e1' : '3px solid #4b5563'
  const tEven = lm ? '#f8fafc' : '#1a2234'
  const tOdd = lm ? '#f1f5f9' : '#0d1117'
  const tDate = lm ? '#e2e8f0' : '#1e293b'
  const tBorder = lm ? '2px solid #cbd5e1' : '2px solid #4b5563'
  const tHeaderText = lm ? '#475569' : '#9ca3af'

  return (
    <div className="flex flex-col gap-4">
      {showPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className={`${card} rounded-2xl p-6 max-w-md w-full mx-4 shadow-xl max-h-[90vh] overflow-y-auto`}>
            <h2 className="text-lg font-bold mb-4">{editItem ? '약속플 수정' : '약속플 추가'}</h2>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <input placeholder="시즌 (예: S26)" value={form.season} onChange={e => setForm({...form, season: e.target.value})} list="promise-season-list" className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <datalist id="promise-season-list">{seasonList.map(s => <option key={s} value={s} />)}</datalist>
              <input type="number" placeholder="회차" value={form.round} onChange={e => setForm({...form, round: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input placeholder="닉네임 *" value={form.nickname} onChange={e => { const v = e.target.value; setForm({...form, nickname: v, soop_id: allSoopIds[v] || form.soop_id}) }} list="promise-nick-datalist" className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <datalist id="promise-nick-datalist">{allNicknames.map(n => <option key={n} value={n} />)}</datalist>
              <input placeholder="SOOP 아이디 *" value={form.soop_id} onChange={e => { const v = e.target.value; setForm({...form, soop_id: v, nickname: soopIdToNick[v] || form.nickname}) }} list="promise-soop-datalist" className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <datalist id="promise-soop-datalist">{Object.keys(soopIdToNick).map(id => <option key={id} value={id} />)}</datalist>
              <div>
                <p className={`text-xs ${subText} mb-1`}>날짜 (선택)</p>
                <input type="date" value={form.date || lastDate} onChange={e => setForm({...form, date: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              </div>
              <input type="number" placeholder="플 갯수" value={form.play_count || ''} onChange={e => setForm({...form, play_count: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <select value={form.kind} onChange={e => setForm({...form, kind: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">종류 선택 (선택)</option>
                {kindOptions.map(k => <option key={k} value={k}>{k}</option>)}
              </select>
              <select value={form.blacklist} onChange={e => setForm({...form, blacklist: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="none">블랙리스트 없음</option>
                <option value="personal">개인사정</option>
                <option value="warning">경고</option>
                <option value="black">블랙</option>
              </select>
              <input placeholder="메모 (선택)" value={form.content} onChange={e => setForm({...form, content: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 ${input}`} />
            </div>
            <div className="flex items-center gap-3 mb-4">
              <span className={`text-sm ${subText}`}>저금통:</span>
              <button onClick={() => setForm({...form, piggybank: true})} className={`px-3 py-1 rounded-lg text-sm ${form.piggybank ? 'bg-green-600 text-white' : btn}`}>O</button>
              <button onClick={() => setForm({...form, piggybank: false})} className={`px-3 py-1 rounded-lg text-sm ${!form.piggybank ? 'bg-red-600 text-white' : btn}`}>X</button>
            </div>
            <div className="flex gap-2">
              <button onClick={handleAdd} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">{editItem ? '수정' : '저장'}</button>
              {editItem && (
                <button onClick={() => { handleDelete(editItem.id, editItem.nickname); setShowPopup(false); setEditItem(null) }} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-sm">삭제</button>
              )}
              <button onClick={() => { setShowPopup(false); setEditItem(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
            </div>
          </div>
        </div>
      )}

      {showRoundPopup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className={`${card} rounded-2xl p-6 max-w-sm w-full mx-4 shadow-xl`}>
            <h2 className="text-lg font-bold mb-4">회차 추가</h2>
            <div className="grid grid-cols-2 gap-3 mb-4">
              <input placeholder="시즌 (예: S26)" value={newSeason} onChange={e => setNewSeason(e.target.value)} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input type="number" placeholder="회차" value={newRound} onChange={e => setNewRound(Number(e.target.value))} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            </div>
            <div className="flex gap-2">
              <button onClick={handleAddRound} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">추가</button>
              <button onClick={() => setShowRoundPopup(false)} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
            </div>
          </div>
        </div>
      )}

      {showBlacklist && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className={`${card} rounded-2xl p-6 max-w-md w-full mx-4 shadow-xl max-h-[50vh] overflow-y-auto`}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold">⚠️ 경고/블랙 현황</h2>
              <button onClick={() => setShowBlacklist(false)} className={`text-lg leading-none ${lm ? 'text-gray-400 hover:text-gray-700' : 'text-gray-500 hover:text-white'}`}>✕</button>
            </div>
            {(() => {
              // 아이디+시즌+회차 기준으로 중복 제거 후 집계
              const seen = new Set<string>()
              const blacklistMap: Record<string, { nickname: string, soop_id: string, black: {season: string, round: number}[], warning: {season: string, round: number}[], personal: {season: string, round: number}[] }> = {}
              items.forEach(i => {
                if (!i.blacklist || i.blacklist === 'none') return
                const dedupeKey = `${i.soop_id}-${i.season}-${i.round}-${i.blacklist}`
                if (seen.has(dedupeKey)) return
                seen.add(dedupeKey)
                const key = i.soop_id
                if (!blacklistMap[key]) blacklistMap[key] = { nickname: i.nickname, soop_id: i.soop_id, black: [], warning: [], personal: [] }
                const roundInfo = { season: i.season, round: i.round }
                if (i.blacklist === 'black') blacklistMap[key].black.push(roundInfo)
                if (i.blacklist === 'warning') blacklistMap[key].warning.push(roundInfo)
                if (i.blacklist === 'personal') blacklistMap[key].personal.push(roundInfo)
                blacklistMap[key].nickname = i.nickname
              })
              const list = Object.values(blacklistMap).sort((a, b) => (b.black.length * 10 + b.warning.length) - (a.black.length * 10 + a.warning.length))
              if (list.length === 0) return <p className={`text-sm text-center py-8 ${lm ? 'text-gray-500' : 'text-gray-400'}`}>경고/블랙 이력이 없어요</p>
              return (
                <div className="space-y-2">
                  {list.map(p => (
                    <div key={p.soop_id} className={`p-3 rounded-xl ${lm ? 'bg-gray-50' : 'bg-gray-800'}`}>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{p.nickname}</span>
                          <span className={`text-xs ${lm ? 'text-gray-500' : 'text-gray-400'}`}>{p.soop_id}</span>
                        </div>
                        <a href={`https://www.sooplive.com/station/${p.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 text-xs">🏠</a>
                      </div>
                      {p.black.length > 0 && (
                        <div className="mb-1">
                          <span className="text-xs font-medium text-red-400">🚫 블랙 {p.black.length}회</span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {p.black.map((r, idx) => <span key={idx} className={`text-xs ${lm ? 'text-gray-500' : 'text-gray-400'}`}>{r.season} {r.round}회</span>)}
                          </div>
                        </div>
                      )}
                      {p.warning.length > 0 && (
                        <div className="mb-1">
                          <span className="text-xs font-medium text-orange-400">⚠️ 경고 {p.warning.length}회</span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {p.warning.map((r, idx) => <span key={idx} className={`text-xs ${lm ? 'text-gray-500' : 'text-gray-400'}`}>{r.season} {r.round}회</span>)}
                          </div>
                        </div>
                      )}
                      {p.personal.length > 0 && (
                        <div>
                          <span className="text-xs font-medium text-yellow-400">🙏 개인사정 {p.personal.length}회</span>
                          <div className="flex flex-wrap gap-1 mt-1">
                            {p.personal.map((r, idx) => <span key={idx} className={`text-xs ${lm ? 'text-gray-500' : 'text-gray-400'}`}>{r.season} {r.round}회</span>)}
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )
            })()}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold">약속플 목록</h2>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setShowBlacklist(true)} className={`px-4 py-2 rounded-lg text-sm ${btn}`}>⚠️ 경고 현황</button>
          <button onClick={() => setShowFilter(!showFilter)} className={`px-4 py-2 rounded-lg text-sm ${showFilter ? 'bg-blue-700 text-white' : btn}`}>🔍 필터/검색</button>
          <button onClick={() => setSortAsc(!sortAsc)} className={`px-4 py-2 rounded-lg text-sm ${btn}`}>{sortAsc ? '🔼 오름차순' : '🔽 내림차순'}</button>
          <button onClick={() => { setShowPopup(true); setEditItem(null); setForm(f => ({...f, nickname: '', soop_id: '', date: lastDate, play_count: 0, kind: '', content: '', piggybank: true, blacklist: 'none'})) }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 추가</button>
        </div>
      </div>

      {showFilter && (
        <div className="flex flex-wrap gap-4">
          <div className={`flex-1 rounded-xl p-4 ${card}`}>
            <h3 className="font-medium mb-3 text-sm">🎮 시즌/회차 필터</h3>
            <div className="flex flex-col gap-2 mb-2">
              <select value={filterSeason} onChange={e => { setFilterSeason(e.target.value); setFilterRound('') }} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">전체 시즌</option>
                {seasonList.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={filterRound} onChange={e => setFilterRound(e.target.value)} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">전체 회차</option>
                {Array.from(new Set(rounds.filter(r => !filterSeason || r.season === filterSeason).map(r => r.round))).sort((a,b) => a-b).map(r => <option key={r} value={r}>{r}회</option>)}
              </select>
            </div>
            <button onClick={() => { setFilterSeason(''); setFilterRound(''); setFilterUndone(false) }} className={`w-full py-1.5 rounded-lg text-xs ${btn}`}>초기화</button>
          </div>
          <div className={`flex-1 rounded-xl p-4 ${card}`}>
            <h3 className="font-medium mb-3 text-sm">🔍 닉네임/아이디 검색 + 합산</h3>
            <input placeholder="닉네임 또는 아이디..." value={searchNick} onChange={e => setSearchNick(e.target.value)} className={`w-full rounded-lg px-3 py-2 text-sm outline-none mb-2 ${input}`} />
            <select value={searchRoundForSum} onChange={e => setSearchRoundForSum(e.target.value)} className={`w-full rounded-lg px-3 py-2 text-sm outline-none mb-3 ${input}`}>
              <option value="">전체 회차 합산</option>
              {Array.from(new Set(rounds.map(r => r.round))).sort((a,b) => a-b).map(r => <option key={r} value={r}>{r}회만</option>)}
            </select>
            {searchNick.trim() && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs text-gray-400">총 {searchResults.length}건</p>
                  <p className="text-xs font-medium text-blue-400">플 합산: {searchTotalPlay}개</p>
                </div>
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {searchResults.map(item => (
                    <button key={item.id} onClick={() => scrollToItem(item.id)} className={`w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-blue-600/20 transition ${subCard}`}>
                      <p className="font-medium">{item.nickname}</p>
                      <p className={subText}>{item.season} {item.round}회 · 플 {item.play_count || 0}개</p>
                    </button>
                  ))}
                  {searchResults.length === 0 && <p className="text-xs text-gray-400">검색 결과가 없어요</p>}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {(() => {
        const activeKey = selectedRound && sortedRounds.some(r => `${r.season}-${r.round}` === selectedRound)
          ? selectedRound
          : sortedRounds.length > 0 ? `${sortedRounds[0].season}-${sortedRounds[0].round}` : null
        return <>
          <div className="flex flex-wrap gap-2 mb-4">
            {sortedRounds.map(r => {
              const key = `${r.season}-${r.round}`
              const rItems = filteredItems.filter(i => i.season === r.season && i.round === r.round)
              const isActive = activeKey === key
              return (
                <button key={r.id} onClick={() => { setSelectedRound(key); localStorage.setItem('promise_selectedRound', key) }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition ${isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : `${btn} border-transparent`}`}>
                  {r.season} {r.round}회
                  {rItems.length > 0 && <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : (lm ? 'bg-gray-200 text-gray-600' : 'bg-gray-700 text-gray-300')}`}>{new Set(rItems.map(i => i.soop_id)).size}명</span>}
                  {rItems.length === 0 && <span onClick={async e => {
                    e.stopPropagation()
                    if (!confirm(`${r.season} ${r.round}회를 삭제할까요?`)) return
                    await supabase.from('promise_rounds').delete().eq('id', r.id)
                    fetchAll()
                  }} className="text-xs text-red-400 hover:text-red-300 ml-1">✕</span>}
                </button>
              )
            })}
          </div>
          {sortedRounds.filter(r => `${r.season}-${r.round}` === activeKey).map(r => {
        const roundItems = filteredItems.filter(i => i.season === r.season && i.round === r.round)
        const totalPlay = roundItems.filter(i => i.piggybank).reduce((acc, i) => acc + (i.play_count || 0), 0)
        const dateGroups: string[] = Array.from(new Set(roundItems.map(i => i.date || '')))
        let globalIdx = 0
        return (
          <div key={r.id} className="mb-8">
            <p className={`text-right text-sm font-bold mb-3 pr-2 ${lm ? 'text-gray-800' : 'text-white'}`}>총 약속플: {totalPlay}</p>

            {/* 데스크탑 테이블 */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr style={{ backgroundColor: tHeader, borderBottom: tHeaderBorder }}>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>날짜</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>닉네임</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>SOOP ID</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>플갯수</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>저금통</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>종류</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>메모</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>블랙리스트</th>
                    <th className="px-5 py-4 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>관리</th>
                  </tr>
                </thead>
                <tbody>
{dateGroups.map(date => {
                    const dateItems = roundItems.filter(i => (i.date || '') === date)
                    return dateItems.map((item, idx) => {
                      const isEven = globalIdx % 2 === 0
                      globalIdx++
                      const isLastRow = idx === dateItems.length - 1
                      const bg = { backgroundColor: isEven ? tEven : tOdd, color: lm ? '#111827' : undefined }
                      const borderStyle: React.CSSProperties = isLastRow ? { ...bg, borderBottom: tBorder } : bg
                      return (
                        <tr key={item.id} ref={el => { itemRefs.current[item.id] = el }}>
                          {idx === 0 && (
                            <td className="px-3 py-3 text-center align-middle whitespace-nowrap" rowSpan={dateItems.length} style={{ backgroundColor: tDate, color: lm ? '#334155' : '#d1d5db', fontFamily: 'Gulim, sans-serif', borderBottom: tBorder }}>
                              {date ? `${Number(date.slice(5,7))}/${Number(date.slice(8,10))}` : '-'}
                            </td>
                          )}
                          <td className="px-3 py-3 text-center font-medium whitespace-nowrap" style={borderStyle}>{item.nickname}</td>
                          <td className="px-3 py-3 text-center whitespace-nowrap" style={borderStyle}><span className="text-xs text-gray-400 mr-1">{item.soop_id}</span><a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400 hover:text-blue-300">🏠</a></td>
                          <td className="px-3 py-3 text-center text-xs whitespace-nowrap" style={borderStyle}>{item.play_count > 0 ? `${item.play_count}개` : ''}</td>
                          <td className="px-3 py-3 text-center whitespace-nowrap" style={borderStyle}><span className={`text-xs px-2 py-0.5 rounded-full ${item.piggybank ? 'bg-green-600/20 text-green-400' : 'bg-red-600/20 text-red-400'}`}>{item.piggybank ? 'O' : 'X'}</span></td>
                          <td className="px-3 py-3 text-center text-xs whitespace-nowrap" style={borderStyle}>{item.kind || ''}</td>
                          <td className="px-3 py-3 text-center text-xs text-gray-400 whitespace-nowrap" style={borderStyle}>{item.content || ''}</td>
                          <td className="px-3 py-3 text-center whitespace-nowrap" style={borderStyle}>{item.blacklist && item.blacklist !== 'none' ? <span className={`text-xs px-2 py-0.5 rounded-full ${blacklistBadge[item.blacklist]}`}>{blacklistLabel[item.blacklist]}</span> : <span></span>}</td>
                          <td className="px-3 py-3 text-center whitespace-nowrap" style={borderStyle}>
                            <button onClick={() => handleEdit(item)} className="text-blue-400 hover:text-blue-300 text-xs">수정</button>
                          </td>
                        </tr>
                      )
                    })
                  })}
                                    {roundItems.length === 0 && (
                    <tr><td colSpan={9} className="text-center text-gray-400 text-sm py-4">아직 추가된 항목이 없어요</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* 모바일 카드 */}
            <div className="md:hidden space-y-2">
              {roundItems.map((item, idx) => (
                <div key={item.id} ref={el => { itemRefs.current[item.id] = el }} className={`rounded-xl p-3 ${idx % 2 === 0 ? (lm ? 'bg-white' : 'bg-gray-900') : (lm ? 'bg-gray-50' : 'bg-gray-800')}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-sm">{item.nickname}</span>
                      <span className="text-xs text-gray-400">{item.soop_id}</span>
                      <a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400">🏠</a>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => handleEdit(item)} className="text-blue-400 text-xs">수정</button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {item.date && <span className="text-gray-400">📅 {Number(item.date.slice(5,7))}/{Number(item.date.slice(8,10))}</span>}
                    {item.play_count > 0 && <span className="px-2 py-0.5 rounded-full bg-gray-700 text-gray-300">🎮 {item.play_count}개</span>}
                    <span className={`px-2 py-0.5 rounded-full ${item.piggybank ? 'bg-green-600/20 text-green-400' : 'bg-red-600/20 text-red-400'}`}>저금통 {item.piggybank ? 'O' : 'X'}</span>
                    {item.kind && <span className="px-2 py-0.5 rounded-full bg-gray-700 text-gray-300">{item.kind}</span>}
                    {item.content && <span className="text-gray-400">📝 {item.content}</span>}
                    {item.blacklist && item.blacklist !== 'none' && <span className={`px-2 py-0.5 rounded-full ${blacklistBadge[item.blacklist]}`}>{blacklistLabel[item.blacklist]}</span>}
                  </div>
                </div>
              ))}
              {roundItems.length === 0 && <p className="text-center text-gray-400 text-sm py-4">아직 추가된 항목이 없어요</p>}
            </div>
            </div>
        )
          })}
        </>
      })()}
      {rounds.length === 0 && <p className="text-center text-gray-400 py-10">회차를 먼저 추가해주세요</p>}
    </div>
  )
}

function RequestsAndMessagesTab({ darkMode, lightMode }: { darkMode: boolean, lightMode: boolean }) {
  const [items, setItems] = useState<any[]>([])
  const [rounds, setRounds] = useState<{season: string, round: number, done: boolean, id: string}[]>([])
  const [showForm, setShowForm] = useState(false)
  const [showRoundForm, setShowRoundForm] = useState(false)
  const [seasonList, setSeasonList] = useState<string[]>([])
  const [newSeason, setNewSeason] = useState('')
  const [newRound, setNewRound] = useState(1)
  const [editTarget, setEditTarget] = useState<any>(null)
  const [selectedRound, setSelectedRound] = useState<string | null>(null)
  const [form, setForm] = useState({ season: '', round: 1, nickname: '', soop_id: '', fanp: false, top_banner: false, bottom_banner: false, request_name: '', memo: '' })

  useEffect(() => {
    setSelectedRound(localStorage.getItem('requests_selectedRound') || null)
  }, [])

  useEffect(() => {
    fetchAll()
    const channel = supabase.channel('requests-messages-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'requests' }, () => fetchAll())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'request_rounds' }, () => fetchAll())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  // 메시지 올 때만 스크롤 (페이지 전체 스크롤 방지)

  const fetchAll = async () => {
    const { data: itemData } = await supabase.from('requests').select('*').order('season').order('round').order('fanp', { ascending: false }).order('top_banner', { ascending: false }).order('bottom_banner', { ascending: false }).order('created_at')
    const { data: roundData } = await supabase.from('request_rounds').select('*').order('season').order('round')
    if (itemData) setItems(itemData)
    if (roundData) {
      setRounds(roundData)
      const sl = Array.from(new Set(roundData.map((d: any) => d.season))) as string[]
      setSeasonList(sl)
      if (sl.length > 0 && !form.season) setForm(f => ({...f, season: sl[sl.length-1]}))
    }
  }

  const handleAddRound = async () => {
    if (!newSeason) return
    await supabase.from('request_rounds').insert({ season: newSeason, round: newRound, done: false })
    setShowRoundForm(false); fetchAll()
  }

  const handleAdd = async () => {
    if (!form.nickname || !form.season) return
    if (!editTarget) {
      const existing = await supabase.from('request_rounds').select('id').eq('season', form.season).eq('round', form.round).limit(1)
      if (!existing.data || existing.data.length === 0) {
        await supabase.from('request_rounds').insert({ season: form.season, round: form.round, done: false })
      }
    }
    if (editTarget) {
      await supabase.from('requests').update(form).eq('id', editTarget.id)
    } else {
      await supabase.from('requests').insert(form)
    }
    setForm(f => ({...f, nickname: '', soop_id: '', fanp: false, top_banner: false, bottom_banner: false, request_name: '', memo: ''}))
    setEditTarget(null); setShowForm(false); fetchAll()
  }

  const handleEditItem = (item: any) => {
    setEditTarget(item)
    setForm({ season: item.season, round: item.round, nickname: item.nickname, soop_id: item.soop_id, fanp: item.fanp, top_banner: item.top_banner, bottom_banner: item.bottom_banner, request_name: item.request_name || '', memo: item.memo || '' })
    setShowForm(true)
  }

  const handleRoundDone = async (id: string, done: boolean) => {
    await supabase.from('request_rounds').update({ done: !done }).eq('id', id); fetchAll()
  }

  const handleDelete = async (id: string, nickname: string) => {
    if (!confirm(`${nickname}을(를) 삭제할까요?`)) return
    await supabase.from('requests').delete().eq('id', id); fetchAll()
  }
  const lm = lightMode
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const subCard = lm ? 'bg-gray-50 text-gray-900' : 'bg-gray-800 text-white'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'
  const tHeader = lm ? '#e2e8f0' : '#1e293b'
  const tHeaderBorder = lm ? '3px solid #cbd5e1' : '3px solid #4b5563'
  const tEven = lm ? '#f8fafc' : '#1a2234'
  const tOdd = lm ? '#f1f5f9' : '#0d1117'
  const tDate = lm ? '#e2e8f0' : '#1e293b'
  const tBorder = lm ? '2px solid #cbd5e1' : '2px solid #4b5563'
  const tHeaderText = lm ? '#475569' : '#9ca3af'
  return (
    <div className="flex-1 min-w-0">
      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold">팬프요청</h2>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => { setShowForm(!showForm); setEditTarget(null) }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 추가</button>
        </div>
      </div>

      {showRoundForm && (
        <div className={`${card} rounded-xl p-4 mb-4`}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <input placeholder="시즌 (예: S26)" value={newSeason} onChange={e => setNewSeason(e.target.value)} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input type="number" placeholder="회차" value={newRound} onChange={e => setNewRound(Number(e.target.value))} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
          </div>
          <div className="flex gap-2">
            <button onClick={handleAddRound} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">추가</button>
            <button onClick={() => setShowRoundForm(false)} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
          </div>
        </div>
      )}

      {showForm && (
        <div className={`${card} rounded-xl p-4 mb-4`}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <input placeholder="시즌 (예: S26)" value={form.season} onChange={e => setForm({...form, season: e.target.value})} list="requests-season-list" className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <datalist id="requests-season-list">{seasonList.map(s => <option key={s} value={s} />)}</datalist>
            <input type="number" placeholder="회차" value={form.round} onChange={e => setForm({...form, round: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input placeholder="닉네임 *" value={form.nickname} onChange={e => setForm({...form, nickname: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input placeholder="신청이름 (선택)" value={form.request_name} onChange={e => setForm({...form, request_name: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input placeholder="메모 (선택)" value={form.memo} onChange={e => setForm({...form, memo: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none col-span-2 ${input}`} />
          </div>
          <div className="flex gap-2 mb-3 flex-wrap">
            <span className={`text-sm ${subText}`}>종류:</span>
            {[{key: 'fanp', label: '팬프로필'}, {key: 'top_banner', label: '상단배너'}, {key: 'bottom_banner', label: '하단배너'}].map(({key, label}) => (
              <label key={key} className="flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={form[key as keyof typeof form] as boolean} onChange={e => setForm({...form, [key]: e.target.checked})} className="w-4 h-4" />
                <span className="text-sm">{label}</span>
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <button onClick={handleAdd} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">{editTarget ? '수정' : '저장'}</button>
            {editTarget && <button onClick={() => { handleDelete(editTarget.id, editTarget.nickname); setShowForm(false); setEditTarget(null) }} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-sm">삭제</button>}
            <button onClick={() => { setShowForm(false); setEditTarget(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
          </div>
        </div>
      )}

      {(() => {
        const filtered = rounds
        const [selRound, setSelRound] = [selectedRound, setSelectedRound]


const firstUndone = filtered.find(r => !r.done)

const activeKey =
  selectedRound &&

  filtered.some(
    r => `${r.season}-${r.round}` === selectedRound
  )
    ? selectedRound
    : filtered.length > 0
      ? `${filtered[0].season}-${filtered[0].round}`
      : null

        return <>
          <div className="flex flex-wrap gap-2 mb-4">
            {filtered.map(({ season, round, done, id }) => {
              const key = `${season}-${round}`
              const rItems = items.filter(i => i.season === season && i.round === round)
              const isActive = activeKey === key
              return (
                <button key={id} onClick={() => { setSelectedRound(key); localStorage.setItem('requests_selectedRound', key) }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition ${isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : `${btn} border-transparent`}`}>
                  {season} {round}회
                  {done && <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20' : 'bg-green-600/20 text-green-400'}`}>완료</span>}
                  {rItems.length === 0 && (
                    <span onClick={async e => {
                      e.stopPropagation()
                      if (!confirm(`${season} ${round}회를 삭제할까요?`)) return
                      await supabase.from('request_rounds').delete().eq('id', id)
                      fetchAll()
                    }} className="text-xs text-red-400 hover:text-red-300 ml-1">✕</span>
                  )}
                </button>
              )
            })}
          </div>
          {filtered.filter(({ season, round }) => `${season}-${round}` === activeKey).map(({ season, round, done, id }) => {
        const roundItems = items.filter(i => i.season === season && i.round === round)
        return (
          <div key={`${season}-${round}`} className="mb-6">
            <div className="flex items-center justify-center gap-2 mb-3">
              <button onClick={() => handleRoundDone(id, done)} className={`text-xs px-3 py-1 rounded-full transition ${done ? 'bg-green-600/20 text-green-400' : 'bg-gray-600/20 text-gray-400'}`}>{done ? '✅ 완료' : '진행중'}</button>
              {done && (
                <button onClick={async () => {
                  if (!confirm(`${season} ${round}회는 완료된 회차예요. 해당 회차 데이터를 삭제할까요?`)) return
                  await supabase.from('requests').delete().eq('season', season).eq('round', round)
                  await supabase.from('request_rounds').delete().eq('id', id)
                  fetchAll()
                }} className="text-xs px-3 py-1 rounded-full bg-red-600/20 text-red-400 hover:bg-red-600/30 transition">🗑 삭제</button>
              )}
            </div>

            {/* 데스크탑 테이블 */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr style={{ backgroundColor: tHeader, borderBottom: tHeaderBorder }}>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>닉네임</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>종류</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>신청이름</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>메모</th>
                    <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>관리</th>
                  </tr>
                </thead>
                <tbody>
                  {roundItems.map((item, idx) => {
                    const bg: React.CSSProperties = { backgroundColor: idx % 2 === 0 ? tEven : tOdd, color: lm ? '#111827' : undefined }
                    const types = [item.fanp && '팬프로필', item.top_banner && '상단배너', item.bottom_banner && '하단배너'].filter(Boolean)
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3 text-center font-medium whitespace-nowrap" style={bg}>{item.nickname}</td>
                        <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}>
                          <div className="flex gap-1 justify-center flex-wrap">
                            {item.fanp && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-600/20 text-blue-400">팬프로필</span>}
                            {item.top_banner && <span className="text-xs px-2 py-0.5 rounded-full bg-purple-600/20 text-purple-400">상단배너</span>}
                            {item.bottom_banner && <span className="text-xs px-2 py-0.5 rounded-full bg-pink-600/20 text-pink-400">하단배너</span>}
                            {types.length === 0 && <span className="text-xs text-gray-500">-</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center text-gray-400 whitespace-nowrap" style={bg}>{item.request_name || ''}</td>
                        <td className="px-4 py-3 text-center text-gray-400 whitespace-nowrap" style={bg}>{item.memo || ''}</td>
                        <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}>
                          <button onClick={() => handleEditItem(item)} className="text-blue-400 hover:text-blue-300 text-xs">수정</button>
                        </td>
                      </tr>
                    )
                  })}
                  {roundItems.length === 0 && <tr><td colSpan={5} className="text-center text-gray-400 text-sm py-4">아직 추가된 항목이 없어요</td></tr>}
                </tbody>
              </table>
            </div>

            {/* 모바일 카드 */}
            <div className="md:hidden space-y-2">
              {roundItems.map((item, idx) => (
                <div key={item.id} className={`rounded-xl p-3 ${idx % 2 === 0 ? (lm ? 'bg-white' : 'bg-gray-900') : (lm ? 'bg-gray-50' : 'bg-gray-800')}`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-sm">{item.nickname}</span>
                    <button onClick={() => handleEditItem(item)} className="text-blue-400 text-xs">수정</button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {item.fanp && <span className="text-xs px-2 py-0.5 rounded-full bg-blue-600/20 text-blue-400">팬프로필</span>}
                    {item.top_banner && <span className="text-xs px-2 py-0.5 rounded-full bg-purple-600/20 text-purple-400">상단배너</span>}
                    {item.bottom_banner && <span className="text-xs px-2 py-0.5 rounded-full bg-pink-600/20 text-pink-400">하단배너</span>}
                    {item.request_name && <span className="text-xs text-gray-400">신청: {item.request_name}</span>}
                    {item.memo && <span className="text-xs text-gray-400">📝 {item.memo}</span>}
                  </div>
                </div>
              ))}
              {roundItems.length === 0 && <p className="text-center text-gray-400 text-sm py-4">아직 추가된 항목이 없어요</p>}
            </div>
          </div>
        )
          })}
        </>
      })()}
      {rounds.length === 0 && <p className="text-center text-gray-400 py-20">회차를 먼저 추가해주세요</p>}
    </div>
  )
}

function ChatPopup({ showChat, setShowChat, lightMode, unreadCount, markAsRead }: { showChat: boolean, setShowChat: (v: boolean) => void, lightMode: boolean, unreadCount: number, markAsRead: () => void }) {
  const [messages, setMessages] = useState<any[]>([])
  const [guestMessages, setGuestMessages] = useState<any[]>([])
  const [content, setContent] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [selectedMsgs, setSelectedMsgs] = useState<string[]>([])
  const [selectMode, setSelectMode] = useState(false)
  const [targetUser, setTargetUser] = useState<string>('all')
  const [users, setUsers] = useState<string[]>([])
  const [guestUsers, setGuestUsers] = useState<string[]>([])
  const [activeTab, setActiveTab] = useState<'member' | 'guest'>('member')
  const [guestTargetUser, setGuestTargetUser] = useState<string>('all')
  const fileRef = useRef<HTMLInputElement>(null)
  const msgContainerRef = useRef<HTMLDivElement>(null)
 const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    setIsAdmin(sessionStorage.getItem('role') === 'admin' || sessionStorage.getItem('username') === '관리자')
  }, [])
  const lm = lightMode
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'
  const input = lm ? 'bg-gray-100 border border-gray-200 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-200 hover:bg-gray-300 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'

const isAtBottomRef = useRef(true)

  // 스크롤 위치 감지
  useEffect(() => {
    const container = msgContainerRef.current
    if (!container) return
    const handleScroll = () => {
      isAtBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < 50
    }
    container.addEventListener('scroll', handleScroll)
    return () => container.removeEventListener('scroll', handleScroll)
  }, [showChat])

  // 팝업 열 때 마지막 채팅으로
  useEffect(() => {
    if (showChat) {
      fetchMessages().then(() => {
        if (msgContainerRef.current) {
          msgContainerRef.current.scrollTop = msgContainerRef.current.scrollHeight
          isAtBottomRef.current = true
        }
      })
      if (isAdmin) {
        fetchUsers()
        fetchGuestUsers()
        fetchGuestMessages()
        const userChannel = supabase.channel('chat-users-sync')
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, () => {
            fetchUsers()
          })
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'chat_guest_messages' }, () => {
            fetchGuestUsers()
          })
          .subscribe()
        return () => { supabase.removeChannel(userChannel) }
      }
    }
  }, [showChat])

  // 채팅 전송 후 맨 아래로 (내가 스크롤 올린 경우엔 X)
  useEffect(() => {
    if (isAtBottomRef.current && msgContainerRef.current) {
      msgContainerRef.current.scrollTop = msgContainerRef.current.scrollHeight
    }
  }, [messages])

  useEffect(() => {
    if (isAtBottomRef.current && msgContainerRef.current) {
      msgContainerRef.current.scrollTop = msgContainerRef.current.scrollHeight
    }
  }, [guestMessages])
  
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        fetchMessages()
        fetchGuestMessages()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  useEffect(() => {
    const channel = supabase.channel('chat-popup-messages-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async () => {
        const { data } = await supabase.from('messages').select('*').order('created_at', { ascending: true })
        if (data) {
          const username = sessionStorage.getItem('username') || 'streamer'
          const isAdminUser = sessionStorage.getItem('role') === 'admin' || username === '관리자'
          const filtered = isAdminUser ? data : data.filter((m: any) => 
            !m.target || m.target === username || m.sender === username
          )
          setMessages(filtered)
        }
        const isAdminNow = sessionStorage.getItem('role') === 'admin' || sessionStorage.getItem('username') === '관리자'
        if (isAdminNow) fetchUsers()
      })
      .subscribe()

    const guestChannel = supabase.channel('chat-popup-guest-messages-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_guest_messages' }, async () => {
        const { data } = await supabase.from('chat_guest_messages').select('*').order('created_at', { ascending: true })
        if (data) setGuestMessages(data)
        const isAdminNow = sessionStorage.getItem('role') === 'admin' || sessionStorage.getItem('username') === '관리자'
        if (isAdminNow) fetchGuestUsers()
      })
      .subscribe()

    return () => { supabase.removeChannel(channel); supabase.removeChannel(guestChannel) }
  }, [])

  const fetchUsers = async () => {
    const { data: registeredUsers } = await supabase.from('users').select('username, role')
    const { data: msgSenders } = await supabase.from('messages').select('sender').neq('sender', '관리자').neq('sender', 'admin').neq('sender', '지그미')
    const registered = registeredUsers ? registeredUsers.filter((u: any) => u.role !== 'admin').map((u: any) => u.username) : []
    const senders = msgSenders ? msgSenders.map((m: any) => m.sender) : []
    const all = Array.from(new Set([...registered, ...senders]))
    setUsers(all)
  }

  const fetchGuestUsers = async () => {
    const { data } = await supabase.from('chat_guest_messages').select('sender').neq('sender', '관리자')
    const senders = data ? data.map((m: any) => m.sender) : []
    setGuestUsers(Array.from(new Set(senders)))
  }

  const fetchMessages = async () => {
    const { data } = await supabase.from('messages').select('*').order('created_at', { ascending: true })
    if (data) {
      const username = sessionStorage.getItem('username') || 'streamer'
      const isAdminUser = sessionStorage.getItem('role') === 'admin' || username === '관리자'
      const filtered = isAdminUser
        ? data
        : data.filter((m: any) => !m.target || m.target === username || m.sender === username)
      setMessages(filtered)
    }
  }

  const fetchGuestMessages = async () => {
    const { data } = await supabase.from('chat_guest_messages').select('*').order('created_at', { ascending: true })
    if (data) setGuestMessages(data)
  }

  const handleSend = async () => {
    if (!content.trim() && !file) return
    let fileUrl = null; let fileName = null
    if (file) {
      const ext = file.name.split('.').pop() || 'jpg'
      const path = `messages/${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('attachments').upload(path, file)
      if (!error) { const { data: urlData } = supabase.storage.from('attachments').getPublicUrl(path); fileUrl = urlData.publicUrl; fileName = file.name }
    }
    // 관리자: 선택한 유저에게 / 일반유저: 자기한테 DM 온 게 있으면 자동으로 관리자에게만
    const username = sessionStorage.getItem('username') || 'streamer'
    let target = null
    if (isAdmin) {
      target = targetUser !== 'all' ? targetUser : null
    } else {
      // 가장 최근에 받은 메시지가 DM이면 관리자에게만, 전체 메시지면 전체공개
      const lastReceivedMsg = [...messages]
        .reverse()
        .find(m => m.sender === '관리자' || m.sender === 'admin')
      if (lastReceivedMsg && lastReceivedMsg.target === username) {
        target = '관리자'
      }
    }
    if (activeTab === 'guest' && isAdmin) {
      const gTarget = guestTargetUser !== 'all' ? guestTargetUser : null
      await supabase.from('chat_guest_messages').insert({ sender: '관리자', content: content || '', file_url: fileUrl, file_name: fileName, target: gTarget })
      setContent(''); setFile(null); fetchGuestMessages()
    } else {
      await supabase.from('messages').insert({ sender: username, content: content || '', file_url: fileUrl, file_name: fileName, target })
      setContent(''); setFile(null); fetchMessages()
    }
  }

  const handleDeleteSelected = async () => {
    if (selectedMsgs.length === 0) return
    if (activeTab === 'guest') {
      await supabase.from('chat_guest_messages').delete().in('id', selectedMsgs)
      setSelectedMsgs([]); fetchGuestMessages()
    } else {
      const toDelete = messages.filter(m => selectedMsgs.includes(m.id) && m.file_url)
      for (const msg of toDelete) {
        const path = msg.file_url.split('/object/public/attachments/')[1]
        if (path) await supabase.storage.from('attachments').remove([decodeURIComponent(path)])
      }
      await supabase.from('messages').delete().in('id', selectedMsgs)
      setSelectedMsgs([]); fetchMessages()
    }
  }

  const handleDeleteAll = async () => {
    if (!confirm('모든 채팅 내역을 삭제할까요?')) return
    if (activeTab === 'guest') {
      await supabase.from('chat_guest_messages').delete().neq('id', '00000000-0000-0000-0000-000000000000')
      setSelectedMsgs([]); fetchGuestMessages()
    } else {
      const fileMsgs = messages.filter(m => m.file_url)
      for (const msg of fileMsgs) {
        const path = msg.file_url.split('/object/public/attachments/')[1]
        if (path) await supabase.storage.from('attachments').remove([decodeURIComponent(path)])
      }
      await supabase.from('messages').delete().neq('id', '00000000-0000-0000-0000-000000000000')
      setSelectedMsgs([]); fetchMessages()
    }
  }

  return (
    <>
      {/* 플로팅 버튼 */}

      {/* 채팅 팝업창 */}
      {showChat && (
        <div className={`fixed bottom-36 right-6 z-50 w-80 ${card} rounded-2xl shadow-2xl border ${lm ? 'border-gray-200' : 'border-gray-700'} flex flex-col`} style={{ height: '480px' }}>
          {/* 헤더 */}
          <div className={`border-b ${lm ? 'border-gray-200' : 'border-gray-700'}`}>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="font-bold text-sm">💬 TALK</span>
              <div className="flex items-center gap-2">
              {isAdmin && (
                <>
                  {selectMode && selectedMsgs.length > 0 && (
                    <button onClick={handleDeleteSelected} className="text-xs bg-red-600 hover:bg-red-700 text-white px-2 py-1 rounded-lg">🗑 {selectedMsgs.length}개</button>
                  )}
                  <button onClick={() => { setSelectMode(!selectMode); setSelectedMsgs([]) }} className={`text-xs px-2 py-1 rounded-lg ${selectMode ? 'bg-blue-600 text-white' : btn}`}>
                    {selectMode ? '취소' : '선택'}
                  </button>
                  {messages.length > 0 && (
                    <button onClick={handleDeleteAll} className="text-xs bg-red-800 hover:bg-red-900 text-white px-2 py-1 rounded-lg">전체삭제</button>
                  )}
                </>
              )}
              <button onClick={() => setShowChat(false)} className={`${subText} hover:text-current text-lg leading-none`}>✕</button>
              </div>
            </div>
            {isAdmin && (
              <div className="flex px-4 pb-2 gap-2">
                <button onClick={() => setActiveTab('member')} className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition ${activeTab === 'member' ? 'bg-blue-600 text-white' : lm ? 'bg-gray-100 text-gray-600' : 'bg-gray-800 text-gray-400'}`}>사용자</button>
                <button onClick={() => setActiveTab('guest')} className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition ${activeTab === 'guest' ? 'bg-blue-600 text-white' : lm ? 'bg-gray-100 text-gray-600' : 'bg-gray-800 text-gray-400'}`}>게스트{guestUsers.length > 0 && <span className="ml-1 text-yellow-400">{guestUsers.length}</span>}</button>
              </div>
            )}
          </div>

          {/* 메시지 영역 */}
          <div ref={msgContainerRef} className="flex-1 overflow-y-auto p-3">
            {(activeTab === 'member' ? messages : guestMessages).length === 0 && <p className={`text-center ${subText} text-sm mt-10`}>아직 메시지가 없어요</p>}
            {(() => {
              let lastDate = ''
              return (activeTab === 'member' ? messages : guestMessages).map((msg) => {
                const msgDate = new Date(msg.created_at).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
                const showDate = msgDate !== lastDate
                lastDate = msgDate
                return (
                  <div key={msg.id}>
                    {showDate && (
                      <div className="flex items-center gap-2 my-3">
                        <div className={`flex-1 h-px ${lm ? 'bg-gray-200' : 'bg-gray-700'}`} />
                        <span className={`text-xs ${subText} px-2`}>{msgDate}</span>
                        <div className={`flex-1 h-px ${lm ? 'bg-gray-200' : 'bg-gray-700'}`} />
                      </div>
                    )}
                    <div className={`mb-2 flex ${msg.sender === '관리자' || msg.sender === 'admin' ? 'justify-start' : 'justify-end'}`}
                      onClick={() => { if (selectMode) setSelectedMsgs(prev => prev.includes(msg.id) ? prev.filter(s => s !== msg.id) : [...prev, msg.id]) }}>
                      <div className={`px-3 py-2 rounded-2xl text-sm max-w-[220px] transition ${selectedMsgs.includes(msg.id) ? 'ring-2 ring-red-500 opacity-70' : msg.sender === '관리자' || msg.sender === 'admin' ? (lm ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-white') : 'bg-blue-600 text-white'}`}>
                        {msg.sender && <p className="text-xs opacity-60 mb-0.5">{msg.sender}{sessionStorage.getItem('username') === '관리자' && <span className="ml-1 text-yellow-400">→ {msg.target || '전체'}</span>}</p>}
                        {msg.content && <p className="text-sm">{msg.content}</p>}
                        {msg.file_url && (
                          /\.(jpg|jpeg|png|gif|webp)$/i.test(msg.file_url || '') ? (
                            <a href={msg.file_url} download={msg.file_name} target="_blank" rel="noopener noreferrer">
                              <img src={msg.file_url} alt={msg.file_name} className="mt-1 max-w-full rounded-lg max-h-36 object-contain hover:opacity-80 cursor-pointer" />
                            </a>
                          ) : (
                            <a href={msg.file_url} download={msg.file_name} className="flex items-center gap-1 mt-1 text-xs underline opacity-80">📎 {msg.file_name}</a>
                          )
                        )}
                        <p className="text-xs opacity-50 mt-0.5">{new Date(msg.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</p>
                      </div>
                    </div>
                  </div>
                )
              })
            })()}
          </div>

          {/* 입력 영역 */}
          {isAdmin && activeTab === 'member' && (
            <div className={`flex items-center gap-2 px-3 pt-2 text-xs ${lm ? 'text-gray-600' : 'text-gray-400'}`}>
              <span>받는사람:</span>
              <select value={targetUser} onChange={e => setTargetUser(e.target.value)} className={`flex-1 rounded-lg px-2 py-1 text-xs outline-none ${lm ? 'bg-gray-100 text-gray-900' : 'bg-gray-800 text-white'}`}>
                <option value="all">전체</option>
                {users.filter(u => u !== '관리자').map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          )}
          {isAdmin && activeTab === 'guest' && (
            <div className={`flex items-center gap-2 px-3 pt-2 text-xs ${lm ? 'text-gray-600' : 'text-gray-400'}`}>
              <span>받는사람:</span>
              <select value={guestTargetUser} onChange={e => setGuestTargetUser(e.target.value)} className={`flex-1 rounded-lg px-2 py-1 text-xs outline-none ${lm ? 'bg-gray-100 text-gray-900' : 'bg-gray-800 text-white'}`}>
                <option value="all">전체</option>
                {guestUsers.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          )}
          {file && (
            <div className={`flex items-center gap-2 px-3 py-1.5 text-xs ${lm ? 'bg-gray-100 border-gray-200' : 'bg-gray-800 border-gray-700'} border-t`}>
              <span>📎 {file.name}</span>
              <button onClick={() => setFile(null)} className="text-red-400 ml-auto">✕</button>
            </div>
          )}
          <div className={`flex gap-2 px-3 py-3 border-t ${lm ? 'border-gray-200' : 'border-gray-700'}`}>
            <button onClick={() => fileRef.current?.click()} className={`px-2 py-2 rounded-lg text-sm ${btn}`}>📎</button>
            <input ref={fileRef} type="file" className="hidden" onChange={e => setFile(e.target.files?.[0] || null)} />
            <input value={content} onChange={e => setContent(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleSend()} placeholder="메시지 입력..." className={`flex-1 rounded-lg px-3 py-2 outline-none text-sm ${input}`} />
            <button onClick={handleSend} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-sm whitespace-nowrap">전송</button>
          </div>
        </div>
      )}
    </>
  )
}

function DopamineTab({ items: suniconItems, lightMode }: { items: any[], lightMode?: boolean }) {
  const [dopItems, setDopItems] = useState<any[]>([])
  const [showForm, setShowForm] = useState(false)
  const [showFilter, setShowFilter] = useState(false)
  const [editItem, setEditItem] = useState<any>(null)
  const [seasons, setSeasons] = useState<{season: string, round: number}[]>([])
  const [filterSeason, setFilterSeason] = useState('')
  const [filterRound, setFilterRound] = useState('')
  const [selectedRound, setSelectedRound] = useState<string | null>(null)
  const [hideCompleteRounds, setHideCompleteRounds] = useState(true)
  const [showEditPopup, setShowEditPopup] = useState(false)
  const [form, setForm] = useState({ sunicon_season: '', sunicon_round: 1, date: '', nickname: '', soop_id: '', homework: '', memo: '' })

  const soopIdToNick: Record<string, string> = {}
  ;[...suniconItems].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).forEach(i => { soopIdToNick[i.soop_id] = i.nickname })
  const nickFreq: Record<string, number> = {}
  suniconItems.forEach(i => { nickFreq[i.nickname] = (nickFreq[i.nickname] || 0) + 1 })
  const allNicknames = Object.entries(nickFreq).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([nick]) => nick)
  const allSoopIds: Record<string, string> = {}
  Object.entries(soopIdToNick).forEach(([id, nick]) => { allSoopIds[nick] = id })

  const lastDate = dopItems.length > 0 ? [...dopItems].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0].date || '' : ''

  useEffect(() => {
    setSelectedRound(localStorage.getItem('dopamine_selectedRound') || null)
  }, [])

  useEffect(() => {
    fetchItems()
    const seasonList = Array.from(new Set(suniconItems.map((i: any) => `${i.season}-${i.round}`))).map(k => { const parts = k.split('-'); const round = Number(parts.pop()); const season = parts.join('-'); return { season, round } })
    setSeasons(seasonList)
    if (seasonList.length > 0) setForm(f => ({...f, sunicon_season: seasonList[seasonList.length-1].season, sunicon_round: seasonList[seasonList.length-1].round}))
  }, [suniconItems])

  const fetchItems = async () => {
    const { data } = await supabase.from('dopamine').select('*').order('sunicon_season').order('sunicon_round').order('date', { nullsFirst: false }).order('created_at')
    if (data) setDopItems(data)
  }

  const handleAdd = async () => {
    if (!form.nickname || !form.soop_id) return
    const autoStatus = form.homework === '약속플 X' ? 'complete' : 'incomplete'
    if (editItem) {
      await supabase.from('dopamine').update({ ...form, date: form.date || lastDate, status: autoStatus }).eq('id', editItem.id)
    } else {
      await supabase.from('dopamine').insert({ ...form, date: form.date || lastDate, status: autoStatus })
    }
    setForm(f => ({...f, nickname: '', soop_id: '', homework: '', memo: ''}))
    setShowForm(false); setEditItem(null); fetchItems()
  }

  const handleEdit = (item: any) => {
    setEditItem(item)
    setForm({ sunicon_season: item.sunicon_season, sunicon_round: item.sunicon_round, date: item.date || '', nickname: item.nickname, soop_id: item.soop_id, homework: item.homework || '', memo: item.memo || '' })
    setShowEditPopup(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('삭제할까요?')) return
    await supabase.from('dopamine').delete().eq('id', id)
    setShowForm(false); setEditItem(null); fetchItems()
  }

  const handleStatusClick = async (id: string, status: string) => {
    const next = status === 'incomplete' ? 'complete' : 'incomplete'
    await supabase.from('dopamine').update({ status: next }).eq('id', id)
    setDopItems(prev => prev.map(i => i.id === id ? {...i, status: next} : i))
  }

  const statusLabel: Record<string, string> = { incomplete: '미완료', complete: '완료' }
  const statusClass: Record<string, string> = { incomplete: 'bg-gray-600/20 text-gray-400', complete: 'bg-green-600/20 text-green-400' }

  const seasonList = Array.from(new Set(seasons.map(s => s.season)))
  const roundList = filterSeason ? seasons.filter(s => s.season === filterSeason).map(s => s.round) : Array.from(new Set(seasons.map(s => s.round)))

  const lm = !!lightMode

  const filteredItems = useMemo(() => dopItems.filter(i => {
    if (filterSeason && i.sunicon_season !== filterSeason) return false
    if (filterRound && i.sunicon_round !== Number(filterRound)) return false
    return true
  }), [dopItems, filterSeason, filterRound])

  const groups = useMemo(() => {
    const all = Array.from(new Set(filteredItems.map(i => `${i.sunicon_season}-${i.sunicon_round}`))).map(k => {
      const parts = k.split('-'); const round = Number(parts.pop()); const season = parts.join('-'); return { season, round }
    })
    if (!hideCompleteRounds) return all
    return all.filter(({ season, round }) => {
      const g = filteredItems.filter(i => i.sunicon_season === season && i.sunicon_round === round)
      return g.length === 0 || g.some(i => i.status !== 'complete')
    })
  }, [filteredItems, hideCompleteRounds])
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const subCard = lm ? 'bg-gray-50 text-gray-900' : 'bg-gray-800 text-white'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'
  const tHeader = lm ? '#e2e8f0' : '#1e293b'
  const tHeaderBorder = lm ? '3px solid #cbd5e1' : '3px solid #4b5563'
  const tEven = lm ? '#f8fafc' : '#1a2234'
  const tOdd = lm ? '#f1f5f9' : '#0d1117'
  const tDate = lm ? '#e2e8f0' : '#1e293b'
  const tBorder = lm ? '2px solid #cbd5e1' : '2px solid #4b5563'
  const tHeaderText = lm ? '#475569' : '#9ca3af'

  return (
    <div className="flex flex-col gap-4">
      {showEditPopup && editItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className={`${card} rounded-2xl p-6 max-w-md w-full mx-4 shadow-xl max-h-[90vh] overflow-y-auto`}>
            <h2 className="text-lg font-bold mb-4">도파민 수정</h2>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <select value={form.sunicon_season} onChange={e => setForm({...form, sunicon_season: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                {seasonList.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <input type="number" placeholder="회차" value={form.sunicon_round} onChange={e => setForm({...form, sunicon_round: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <div><p className={`text-xs ${subText} mb-1`}>날짜</p><input type="date" value={form.date} onChange={e => setForm({...form, date: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div>
              <div />
              <input placeholder="닉네임" value={form.nickname} onChange={e => setForm({...form, nickname: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <input placeholder="SOOP 아이디" value={form.soop_id} onChange={e => setForm({...form, soop_id: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
              <select value={form.homework} onChange={e => setForm({...form, homework: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">숙제 선택</option>
                <option value="역팬">역팬</option>
                <option value="약방">약방</option>
                <option value="움방">움방</option>
                <option value="약속플 X">약속플 X</option>
              </select>
              <input placeholder="메모 (선택)" value={form.memo} onChange={e => setForm({...form, memo: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { handleAdd(); setShowEditPopup(false) }} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">저장</button>
              <button onClick={() => { handleDelete(editItem.id); setShowEditPopup(false) }} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-sm">삭제</button>
              <button onClick={() => { setShowEditPopup(false); setEditItem(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
            </div>
          </div>
        </div>
      )}
      <div className="flex justify-between items-center flex-wrap gap-2">
        <h2 className="text-lg font-bold">도파민 숙제</h2>
        <div className="flex gap-2">
          <button onClick={() => setShowFilter(!showFilter)} className={`px-4 py-2 rounded-lg text-sm ${showFilter ? 'bg-blue-700 text-white' : btn}`}>🔍 필터</button>
          <button onClick={() => setHideCompleteRounds(!hideCompleteRounds)} className={`px-4 py-2 rounded-lg text-sm ${hideCompleteRounds ? 'bg-green-700 text-white' : btn}`}>{hideCompleteRounds ? '✅ 완료 숨김' : '완료 보기'}</button>
          <button onClick={() => { setShowForm(!showForm); setEditItem(null); setForm(f => ({...f, nickname: '', soop_id: '', homework: '', memo: ''})) }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 추가</button>
        </div>
      </div>

      {showFilter && (
        <div className="flex flex-wrap gap-4">
          <div className={`flex-1 rounded-xl p-4 ${card}`}>
            <h3 className="font-medium mb-3 text-sm">🎮 시즌/회차 필터</h3>
            <div className="flex flex-col gap-2 mb-2">
              <select value={filterSeason} onChange={e => { setFilterSeason(e.target.value); setFilterRound('') }} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">전체 시즌</option>
                {seasonList.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={filterRound} onChange={e => setFilterRound(e.target.value)} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
                <option value="">전체 회차</option>
                {roundList.map(r => <option key={r} value={r}>{r}회</option>)}
              </select>
            </div>
            <button onClick={() => { setFilterSeason(''); setFilterRound('') }} className={`w-full py-1.5 rounded-lg text-xs ${btn}`}>초기화</button>
          </div>
        </div>
      )}

      {showForm && (
        <div className={`${card} rounded-xl p-4`}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <select value={form.sunicon_season} onChange={e => setForm({...form, sunicon_season: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
              {seasonList.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <input type="number" placeholder="회차" value={form.sunicon_round} onChange={e => setForm({...form, sunicon_round: Number(e.target.value)})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <div><p className={`text-xs ${subText} mb-1`}>날짜</p>
            <input type="date" value={form.date || lastDate} onChange={e => setForm({...form, date: e.target.value})} className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${input}`} /></div>
            <div />
            <input placeholder="닉네임 *" value={form.nickname} onChange={e => { const v = e.target.value; setForm({...form, nickname: v, soop_id: allSoopIds[v] || form.soop_id}) }} list="dop-nick-list" className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <datalist id="dop-nick-list">{allNicknames.map(n => <option key={n} value={n} />)}</datalist>
            <input placeholder="SOOP 아이디 *" value={form.soop_id} onChange={e => setForm({...form, soop_id: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <select value={form.homework} onChange={e => setForm({...form, homework: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
              <option value="">숙제 선택 *</option>
              <option value="역팬">역팬</option>
              <option value="약방">약방</option>
              <option value="움방">움방</option>
              <option value="약속플 X">약속플 X</option>
            </select>
            <input placeholder="메모 (선택)" value={form.memo} onChange={e => setForm({...form, memo: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
          </div>
          <div className="flex gap-2">
            <button onClick={handleAdd} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">{editItem ? '수정' : '저장'}</button>
            {editItem && <button onClick={() => handleDelete(editItem.id)} className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg text-sm">삭제</button>}
            <button onClick={() => { setShowForm(false); setEditItem(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
          </div>
        </div>
      )}

{(() => {
        const activeKey = selectedRound && groups.some(g => `${g.season}-${g.round}` === selectedRound)
          ? selectedRound
          : groups.length > 0 ? `${groups[0].season}-${groups[0].round}` : null
        return <>
          <div className="flex flex-wrap gap-2 mb-4">
            {groups.map(({ season, round }) => {
              const key = `${season}-${round}`
              const g = filteredItems.filter(i => i.sunicon_season === season && i.sunicon_round === round)
              const done = g.filter(i => i.status === 'complete').length
              const total = g.length
              const isActive = activeKey === key
              return (
                <button key={key} onClick={() => { setSelectedRound(key); localStorage.setItem('dopamine_selectedRound', key) }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm border transition ${isActive
                    ? 'bg-blue-600 text-white border-blue-600'
                    : `${btn} border-transparent`}`}>
                  {season} {round}회
                  {total > 0 && <span className={`text-xs px-1.5 py-0.5 rounded-full ${isActive ? 'bg-white/20 text-white' : (lm ? 'bg-gray-200 text-gray-600' : 'bg-gray-700 text-gray-300')}`}>{done}/{total}</span>}
                </button>
              )
            })}
          </div>
          {groups.filter(({ season, round }) => `${season}-${round}` === activeKey).map(({ season, round }) => {
            const groupItems = filteredItems.filter(i => i.sunicon_season === season && i.sunicon_round === round)
            const dateGroups = Array.from(new Set(groupItems.map(i => i.date || '')))
            let rowIdx = 0
            return (
              <div key={`${season}-${round}`}>
                {/* 데스크탑 테이블 */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr style={{ backgroundColor: tHeader, borderBottom: tHeaderBorder }}>
                        <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>날짜</th>
                        <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>닉네임</th>
                        <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>아이디</th>
                        <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>숙제</th>
                        <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>메모</th>
                        <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>상태</th>
                        <th className="px-4 py-3 text-center text-sm font-medium whitespace-nowrap" style={{ color: tHeaderText }}>관리</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dateGroups.map(date => {
                        const dateItems = groupItems.filter(i => (i.date || '') === date)
                        return dateItems.map((item, idx) => {
                          const isEven = rowIdx % 2 === 0
                          const isLast = idx === dateItems.length - 1
                          rowIdx++
                          const bg: React.CSSProperties = { backgroundColor: isEven ? tEven : tOdd, color: lm ? '#111827' : undefined, ...(isLast ? { borderBottom: tBorder } : {}) }
                          return (
                            <tr key={item.id}>
                              {idx === 0 && (
                                <td className="px-4 py-3 text-center whitespace-nowrap align-middle" rowSpan={dateItems.length} style={{ backgroundColor: tDate, color: lm ? '#334155' : '#d1d5db', fontFamily: 'Gulim, sans-serif', borderBottom: tBorder }}>
                                  {item.date ? `${Number(item.date.slice(5,7))}/${Number(item.date.slice(8,10))}` : '-'}
                                </td>
                              )}
                              <td className="px-4 py-3 text-center font-medium whitespace-nowrap" style={bg}>{item.nickname}</td>
                              <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}><span className="text-sm text-gray-400 mr-1">{item.soop_id}</span><a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400">🏠</a></td>
                              <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}>{item.homework || '-'}</td>
                              <td className="px-4 py-3 text-center text-gray-400 whitespace-nowrap" style={bg}>{item.memo || ''}</td>
                              <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}>
                                <button onClick={() => handleStatusClick(item.id, item.status)} className={`text-xs px-2 py-0.5 rounded-full cursor-pointer ${statusClass[item.status] || statusClass.incomplete}`}>
                                  {statusLabel[item.status] || '미완료'}
                                </button>
                              </td>
                              <td className="px-4 py-3 text-center whitespace-nowrap" style={bg}>
                                <button onClick={() => handleEdit(item)} className="text-blue-400 hover:text-blue-300 text-xs">수정</button>
                              </td>
                            </tr>
                          )
                        })
                      })}
                      {groupItems.length === 0 && <tr><td colSpan={7} className="text-center text-gray-400 py-10">아직 추가된 항목이 없어요</td></tr>}
                    </tbody>
                  </table>
                </div>

                {/* 모바일 카드 */}
                <div className="md:hidden space-y-2">
                  {groupItems.map((item, idx) => (
                    <div key={item.id} className={`rounded-xl p-3 mb-1 ${idx % 2 === 0 ? (lm ? 'bg-white' : 'bg-gray-900') : (lm ? 'bg-gray-50' : 'bg-gray-800')}`}>
                      <div className="flex items-center justify-between mb-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm">{item.nickname}</span>
                          <span className="text-xs text-gray-400">{item.soop_id}</span>
                          <a href={`https://www.sooplive.com/station/${item.soop_id}`} target="_blank" rel="noopener noreferrer" className="text-blue-400">🏠</a>
                        </div>
                        <button onClick={() => handleEdit(item)} className="text-blue-400 text-xs">수정</button>
                      </div>
                      <div className="flex flex-wrap gap-2 text-xs">
                        {item.date && <span className="text-gray-400">📅 {Number(item.date.slice(5,7))}/{Number(item.date.slice(8,10))}</span>}
                        {item.homework && <span className="px-2 py-0.5 rounded-full bg-gray-700 text-gray-300">{item.homework}</span>}
                        {item.memo && <span className="text-gray-400">📝 {item.memo}</span>}
                        <button onClick={() => handleStatusClick(item.id, item.status)} className={`text-xs px-2 py-0.5 rounded-full cursor-pointer ${statusClass[item.status] || statusClass.incomplete}`}>
                          {statusLabel[item.status] || '미완료'}
                        </button>
                      </div>
                    </div>
                  ))}
                  {groupItems.length === 0 && <p className="text-center text-gray-400 py-10">아직 추가된 항목이 없어요</p>}
                </div>
              </div>
            )
          })}
        </>
      })()}
      {filteredItems.length === 0 && <p className="text-center text-gray-400 py-10">아직 추가된 항목이 없어요</p>}
    </div>
  )
}

function BookmarksTab({ lightMode }: { lightMode: boolean }) {
  const [items, setItems] = useState<any[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editItem, setEditItem] = useState<any>(null)
  const [form, setForm] = useState({ title: '', url: '', color: 'blue' })
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    setIsAdmin(sessionStorage.getItem('role') === 'admin' || sessionStorage.getItem('username') === '관리자')
  }, [])

  const lm = lightMode
  const card = lm ? 'bg-white text-gray-900' : 'bg-gray-900 text-white'
  const subCard = lm ? 'bg-gray-50' : 'bg-gray-800'
  const input = lm ? 'bg-white border border-gray-300 text-gray-900' : 'bg-gray-800 text-white'
  const btn = lm ? 'bg-gray-100 hover:bg-gray-200 text-gray-700' : 'bg-gray-800 hover:bg-gray-700'
  const subText = lm ? 'text-gray-500' : 'text-gray-400'

  const colorMap: Record<string, { bg: string, icon: string }> = {
    blue:   { bg: lm ? '#e0f2fe' : '#1e3a5f', icon: '#0369a1' },
    green:  { bg: lm ? '#dcfce7' : '#14532d', icon: '#16a34a' },
    yellow: { bg: lm ? '#fef9c3' : '#713f12', icon: '#ca8a04' },
    pink:   { bg: lm ? '#fce7f3' : '#500724', icon: '#db2777' },
    purple: { bg: lm ? '#ede9fe' : '#2e1065', icon: '#7c3aed' },
    red:    { bg: lm ? '#fee2e2' : '#450a0a', icon: '#dc2626' },
  }

  useEffect(() => {
    fetchItems()
    const channel = supabase.channel('bookmarks-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookmarks' }, () => fetchItems())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  const fetchItems = async () => {
    const { data } = await supabase.from('bookmarks').select('*').order('created_at')
    if (data) setItems(data)
  }

  const handleAdd = async () => {
    if (!form.title || !form.url) return
    const url = form.url.startsWith('http') ? form.url : `https://${form.url}`
    if (editItem) {
      await supabase.from('bookmarks').update({ ...form, url }).eq('id', editItem.id)
    } else {
      await supabase.from('bookmarks').insert({ ...form, url })
    }
    setForm({ title: '', url: '', color: 'blue' })
    setEditItem(null)
    setShowForm(false)
    fetchItems()
  }

  const handleDelete = async (id: string) => {
    if (!confirm('삭제할까요?')) return
    await supabase.from('bookmarks').delete().eq('id', id)
    fetchItems()
  }

  const handleEdit = (item: any) => {
    setEditItem(item)
    setForm({ title: item.title, url: item.url, color: item.color || 'blue' })
    setShowForm(true)
  }

  const colorOptions = [
    { key: 'blue', label: '파랑' },
    { key: 'green', label: '초록' },
    { key: 'yellow', label: '노랑' },
    { key: 'pink', label: '분홍' },
    { key: 'purple', label: '보라' },
    { key: 'red', label: '빨강' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-bold">⭐ 즐겨찾기</h2>
        {isAdmin && (
          <button onClick={() => { setShowForm(!showForm); setEditItem(null); setForm({ title: '', url: '', color: 'blue' }) }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 추가</button>
        )}
      </div>

      {showForm && isAdmin && (
        <div className={`${card} rounded-xl p-4`}>
          <div className="grid grid-cols-2 gap-3 mb-3">
            <input placeholder="이름 *" value={form.title} onChange={e => setForm({...form, title: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
            <input placeholder="URL * (예: sooplive.com)" value={form.url} onChange={e => setForm({...form, url: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${input}`} />
          </div>
          <div className="mb-3">
            <p className={`text-xs ${subText} mb-2`}>색상 선택:</p>
            <div className="flex gap-2 flex-wrap">
              {colorOptions.map(({ key, label }) => (
                <button key={key} onClick={() => setForm({...form, color: key})} className={`px-3 py-1.5 rounded-lg text-xs transition ${form.color === key ? 'ring-2 ring-blue-500' : ''}`} style={{ backgroundColor: colorMap[key].bg, color: colorMap[key].icon }}>{label}</button>
              ))}
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={handleAdd} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">{editItem ? '수정' : '저장'}</button>
            <button onClick={() => { setShowForm(false); setEditItem(null) }} className={`flex-1 py-2 rounded-lg text-sm ${btn}`}>취소</button>
          </div>
        </div>
      )}

      {items.length === 0 && !showForm && (
        <p className={`text-center py-20 ${subText}`}>아직 즐겨찾기가 없어요</p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {items.map(item => {
          const c = colorMap[item.color] || colorMap.blue
          const domain = (() => { try { return new URL(item.url).hostname } catch { return item.url } })()
          return (
            <div key={item.id} className="relative group">
              <a href={item.url} target="_blank" rel="noopener noreferrer" className={`${card} border ${lm ? 'border-gray-200 hover:border-gray-300' : 'border-gray-700 hover:border-gray-500'} rounded-xl p-4 flex items-center gap-3 transition cursor-pointer no-underline block`}>
                <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: c.bg }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={c.icon} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm truncate">{item.title}</p>
                  <p className={`text-xs ${subText} truncate`}>{domain}</p>
                </div>
              </a>
              {isAdmin && (
                <div className="absolute top-2 right-2 hidden group-hover:flex gap-1">
                  <button onClick={() => handleEdit(item)} className="w-6 h-6 rounded bg-blue-600 text-white text-xs flex items-center justify-center hover:bg-blue-700">✏</button>
                  <button onClick={() => handleDelete(item.id)} className="w-6 h-6 rounded bg-red-600 text-white text-xs flex items-center justify-center hover:bg-red-700">✕</button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function GoodsSection({ darkMode, seasonList }: { darkMode: boolean, seasonList: string[] }) {
  return <div />
}

function DopamineTabStandalone({ lightMode, targetRound }: { lightMode: boolean, targetRound?: string }) {
  const [suniconItems, setSuniconItems] = useState<any[]>([])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    supabase.from('sunicon').select('*').then(({ data }) => {
      if (data) setSuniconItems(data)
      setReady(true)
    })
  }, [])
  if (!ready) return null
  return <DopamineTab items={suniconItems} lightMode={lightMode} />
}