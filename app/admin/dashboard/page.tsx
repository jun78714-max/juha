'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { Bell, Key, MessageCircle, FileText, Sun, Moon, Trash2, Users, Download, Settings } from 'lucide-react'

const tabs = [
  { id: 'popup', label: '공지 관리', icon: Bell },
  { id: 'password', label: '비밀번호 변경', icon: Key },
  { id: 'users', label: '사용자 관리', icon: Users },
  { id: 'tabmanage', label: '탭 관리', icon: Settings },
  { id: 'logs', label: '로그 기록', icon: FileText },
  { id: 'backup', label: '데이터 백업', icon: Download },
]

export default function AdminDashboard() {
  const [activeTab, setActiveTab] = useState('popup')
  const [darkMode, setDarkMode] = useState(() => {
  if (typeof window !== 'undefined') return localStorage.getItem('lightMode') !== 'true'
  return true
})
  const router = useRouter()

  useEffect(() => {
    const role = sessionStorage.getItem('role')
    if (role !== 'admin') {
      router.push('/streamer')
    }
  }, [])

  const handleLogout = () => {
    sessionStorage.removeItem('role')
    router.push('/admin')
  }

  return (
    <div className={`min-h-screen ${darkMode ? 'bg-gray-950 text-white' : 'bg-gray-50 text-gray-900'}`}>
      <header className={`${darkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200'} border-b px-6 py-4 flex items-center justify-between`}>
        <h1 className="text-xl font-bold">스유리<span className="text-sm font-normal text-gray-400">관리자</span></h1>
        <div className="flex items-center gap-3">
          <button onClick={() => { const next = !darkMode; setDarkMode(next); localStorage.setItem('lightMode', String(!next)) }} className="p-2 rounded-lg hover:bg-gray-700/50">
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button onClick={() => router.push('/streamer/dashboard')} className="text-sm text-gray-400 hover:text-white">스트리머</button>
          <button onClick={handleLogout} className="text-sm text-gray-400 hover:text-white">로그아웃</button>
        </div>
      </header>

      <div className={`${darkMode ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200'} border-b px-6 flex gap-1 overflow-x-auto`}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition ${
              activeTab === tab.id
                ? 'border-blue-500 text-blue-500'
                : `border-transparent ${darkMode ? 'text-gray-400 hover:text-white' : 'text-gray-500 hover:text-gray-900'}`
            }`}
          >
            <tab.icon size={16} />
            {tab.label}
          </button>
        ))}
      </div>

      <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-6">
        {activeTab === 'popup' && <PopupTab darkMode={darkMode} />}
        {activeTab === 'password' && <PasswordTab darkMode={darkMode} />}
        {activeTab === 'users' && <UsersTab darkMode={darkMode} />}
        {activeTab === 'tabmanage' && <TabManageTab darkMode={darkMode} />}
        {activeTab === 'logs' && <LogsTab darkMode={darkMode} />}
        {activeTab === 'backup' && <BackupTab darkMode={darkMode} />}
      </main>
    </div>
  )
}

function PopupTab({ darkMode }: { darkMode: boolean }) {
  const [content, setContent] = useState('')
  const [target, setTarget] = useState('streamer')
  const [isMarquee, setIsMarquee] = useState(false)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  const handleSubmit = async () => {
    if (!content.trim()) return
    setLoading(true)
    await supabase.from('popups').update({ is_active: false }).eq('target', target)
    await supabase.from('popups').insert({ content, target, is_active: true, is_marquee: isMarquee })
    setContent('')
    setSuccess(true)
    setTimeout(() => setSuccess(false), 3000)
    setLoading(false)
  }

  const handleDeactivate = async () => {
    await supabase.from('popups').update({ is_active: false }).eq('target', target)
    setSuccess(true)
    setTimeout(() => setSuccess(false), 3000)
  }

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-bold mb-4">공지 알림 작성</h2>
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setTarget('streamer')}
          className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
            target === 'streamer' ? 'bg-blue-600 text-white' : darkMode ? 'bg-gray-800 text-gray-400' : 'bg-gray-200 text-gray-600'
          }`}
        >
          스트리머 페이지
        </button>
      </div>
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="공지에 표시할 내용을 입력하세요..."
        rows={4}
        className={`w-full rounded-lg px-4 py-3 mb-3 outline-none resize-none ${darkMode ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-900'}`}
      />
      <div className="flex gap-2 mb-3">
        <button onClick={() => setIsMarquee(false)} className={`flex-1 py-2 rounded-lg text-sm font-medium transition ${!isMarquee ? 'bg-blue-600 text-white' : darkMode ? 'bg-gray-800 text-gray-400' : 'bg-gray-200 text-gray-600'}`}>
          📌 가운데 고정
        </button>
        <button onClick={() => setIsMarquee(true)} className={`flex-1 py-2 rounded-lg text-sm font-medium transition ${isMarquee ? 'bg-blue-600 text-white' : darkMode ? 'bg-gray-800 text-gray-400' : 'bg-gray-200 text-gray-600'}`}>
          📢 전광판 (깜빡이기)
        </button>
      </div>
      {success && <p className="text-green-400 text-sm mb-3">✅ 완료됐어요!</p>}
      <div className="flex gap-2">
        <button onClick={handleSubmit} disabled={loading} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm font-medium">
          공지 띄우기
        </button>
        <button onClick={handleDeactivate} className={`flex-1 py-2 rounded-lg text-sm font-medium ${darkMode ? 'bg-gray-800 hover:bg-gray-700 text-gray-300' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'}`}>
          공지 끄기
        </button>
      </div>
    </div>
  )
}

function PasswordTab({ darkMode }: { darkMode: boolean }) {
  const [newPassword, setNewPassword] = useState('')
  const [newChatCode, setNewChatCode] = useState('')
  const [chatActive, setChatActive] = useState(true)
  const [loading, setLoading] = useState(false)
  const [chatLoading, setChatLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [chatSuccess, setChatSuccess] = useState(false)

  useEffect(() => {
    supabase.from('passwords').select('is_active').eq('role', 'chat_guest').single().then(({ data }) => {
      if (data) setChatActive(data.is_active ?? true)
    })
  }, [])

  const handleChange = async () => {
    if (!newPassword.trim()) return
    setLoading(true)
    await supabase.from('passwords').update({ password: newPassword }).eq('role', 'admin')
    setNewPassword('')
    setSuccess(true)
    setTimeout(() => setSuccess(false), 3000)
    setLoading(false)
  }

  const handleChatCodeChange = async () => {
    if (!newChatCode.trim()) return
    setChatLoading(true)
    await supabase.from('passwords').update({ password: newChatCode }).eq('role', 'chat_guest')
    setNewChatCode('')
    setChatSuccess(true)
    setTimeout(() => setChatSuccess(false), 3000)
    setChatLoading(false)
  }

  const handleToggleChatActive = async () => {
    const next = !chatActive
    await supabase.from('passwords').update({ is_active: next }).eq('role', 'chat_guest')
    setChatActive(next)
  }

  return (
    <div className="max-w-lg flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-bold mb-4">관리자 비밀번호 변경</h2>
        <input
          type="password"
          placeholder="새 비밀번호"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          className={`w-full rounded-lg px-4 py-3 mb-3 outline-none ${darkMode ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-900'}`}
        />
        {success && <p className="text-green-400 text-sm mb-3">✅ 변경됐어요!</p>}
        <button onClick={handleChange} disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm font-medium">
          변경하기
        </button>
      </div>
      <div>
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-lg font-bold">채팅 전용 비밀코드</h2>
          <button
            onClick={handleToggleChatActive}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
              chatActive ? 'bg-green-600 hover:bg-green-700 text-white' : 'bg-gray-600 hover:bg-gray-500 text-white'
            }`}
          >
            <span className={`w-2 h-2 rounded-full ${chatActive ? 'bg-green-300' : 'bg-gray-400'}`} />
            {chatActive ? 'ON' : 'OFF'}
          </button>
        </div>
        <p className={`text-xs mb-3 ${darkMode ? 'text-gray-400' : 'text-gray-500'}`}>
          {chatActive ? '현재 활성화됨 — 코드 입력 시 Talk 채팅창으로 이동해요' : '현재 비활성화됨 — 코드를 입력해도 이동하지 않아요'}
        </p>
        <input
          type="text"
          placeholder="새 비밀코드"
          value={newChatCode}
          onChange={(e) => setNewChatCode(e.target.value)}
          className={`w-full rounded-lg px-4 py-3 mb-3 outline-none ${darkMode ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-900'}`}
        />
        {chatSuccess && <p className="text-green-400 text-sm mb-3">✅ 변경됐어요!</p>}
        <button onClick={handleChatCodeChange} disabled={chatLoading} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm font-medium">
          변경하기
        </button>
      </div>
    </div>
  )
}

function MessagesTab({ darkMode }: { darkMode: boolean }) {
  const [messages, setMessages] = useState<any[]>([])
  const [content, setContent] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [file, setFile] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    fetchMessages()
    const interval = setInterval(fetchMessages, 5000)
    return () => clearInterval(interval)
  }, [])

  const isAtBottomRef = useRef(true)

  useEffect(() => {
    const container = bottomRef.current?.parentElement
    if (!container) return
    const handleScroll = () => {
      isAtBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < 50
    }
    container.addEventListener('scroll', handleScroll)
    return () => container.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (isAtBottomRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages])

  const fetchMessages = async () => {
    const { data } = await supabase.from('messages').select('*').order('created_at', { ascending: true })
    if (data) setMessages(data)
  }

  const handleSend = async () => {
    if (!content.trim() && !file) return
    let fileUrl = null
    let fileName = null
    if (file) {
      const ext = file.name.split('.').pop() || 'jpg'
      const path = `messages/${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('attachments').upload(path, file)
      if (!error) {
        const { data: urlData } = supabase.storage.from('attachments').getPublicUrl(path)
        fileUrl = urlData.publicUrl
        fileName = file.name
      }
    }
    await supabase.from('messages').insert({ sender: 'admin', content: content || null, file_url: fileUrl, file_name: fileName })
    setContent('')
    setFile(null)
    fetchMessages()
  }

  const toggleSelect = (id: string) => {
    setSelected(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id])
  }

  const handleDelete = async () => {
    if (selected.length === 0) return
    // 파일도 같이 삭제
    const toDelete = messages.filter(m => selected.includes(m.id) && m.file_url)
    for (const msg of toDelete) {
      const path = msg.file_url.split('/attachments/')[1]
      if (path) await supabase.storage.from('attachments').remove([path])
    }
    await supabase.from('messages').delete().in('id', selected)
    setSelected([])
    fetchMessages()
  }

  return (
    <div className="max-w-lg">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold">소통창구</h2>
        <div className="flex gap-2">
          {selected.length > 0 && (
            <button onClick={handleDelete} className="flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-sm">
              <Trash2 size={14} /> {selected.length}개 삭제
            </button>
          )}
          {messages.length > 0 && (
            <button onClick={async () => {
              if (!confirm('모든 채팅 내역을 삭제할까요?')) return
              const fileMsgs = messages.filter(m => m.file_url)
              for (const msg of fileMsgs) {
                const path = msg.file_url.split('/object/public/attachments/')[1]
                if (path) await supabase.storage.from('attachments').remove([decodeURIComponent(path)])
              }
              await supabase.from('messages').delete().neq('id', '00000000-0000-0000-0000-000000000000')
              setSelected([])
              fetchMessages()
            }} className="flex items-center gap-1 bg-red-800 hover:bg-red-900 text-white px-3 py-1.5 rounded-lg text-sm">
              <Trash2 size={14} /> 전체 삭제
            </button>
          )}
        </div>
      </div>
      <div className={`rounded-xl p-4 h-80 overflow-y-auto mb-4 ${darkMode ? 'bg-gray-900' : 'bg-gray-100'}`}>
        {messages.length === 0 && <p className="text-center text-gray-400 text-sm mt-10">아직 메시지가 없어요</p>}
        {messages.map((msg) => (
          <div key={msg.id} onClick={() => toggleSelect(msg.id)}
            className={`mb-3 flex ${msg.sender === 'admin' ? 'justify-end' : 'justify-start'} cursor-pointer`}>
            <div className={`px-4 py-2 rounded-2xl text-sm max-w-xs transition ${
              selected.includes(msg.id) ? 'ring-2 ring-red-500 opacity-70' :
              msg.sender === 'admin' ? 'bg-blue-600 text-white' : darkMode ? 'bg-gray-700 text-white' : 'bg-white text-gray-900'
            }`}>
              {msg.content && <p>{msg.content}</p>}
              {msg.file_url && (
                /\.(jpg|jpeg|png|gif|webp)$/i.test(msg.file_name || '') ? (
                  <a href={msg.file_url} download={msg.file_name} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}>
                    <img src={msg.file_url} alt={msg.file_name} className="mt-1 max-w-full rounded-lg max-h-48 object-contain hover:opacity-80 cursor-pointer" />
                  </a>
                ) : (
                  <a href={msg.file_url} download={msg.file_name} onClick={e => e.stopPropagation()} className="flex items-center gap-1 mt-1 text-xs underline opacity-80 hover:opacity-100">
                    📎 {msg.file_name}
                  </a>
                )
              )}
              <p className="text-xs opacity-60 mt-1">{new Date(msg.created_at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
      {file && (
        <div className={`flex items-center gap-2 px-3 py-2 mb-2 rounded-lg text-xs ${darkMode ? 'bg-gray-800' : 'bg-gray-100'}`}>
          <span>📎 {file.name}</span>
          <button onClick={() => setFile(null)} className="text-red-400 hover:text-red-300 ml-auto">✕</button>
        </div>
      )}
      <div className="flex gap-2">
        <button onClick={() => fileRef.current?.click()} className={`px-3 py-2 rounded-lg text-sm ${darkMode ? 'bg-gray-800 hover:bg-gray-700' : 'bg-gray-200 hover:bg-gray-300'}`}>📎</button>
        <input ref={fileRef} type="file" className="hidden" onChange={e => setFile(e.target.files?.[0] || null)} />
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="메시지 입력..."
          className={`flex-1 rounded-lg px-4 py-2 outline-none text-sm ${darkMode ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-900'}`}
        />
        <button onClick={handleSend} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">전송</button>
      </div>
      <p className="text-xs text-gray-500 mt-2">메시지 클릭해서 선택 후 삭제 가능해요</p>
    </div>
  )
}

function LogsTab({ darkMode }: { darkMode: boolean }) {
  const [logs, setLogs] = useState<any[]>([])
  const [selected, setSelected] = useState<string[]>([])

  useEffect(() => {
    fetchLogs()
    const channel = supabase.channel('logs-changes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'logs' }, () => fetchLogs())
      .subscribe()
    return () => { supabase.removeChannel(channel) }
  }, [])

  const fetchLogs = async () => {
    const { data } = await supabase.from('logs').select('*').order('created_at', { ascending: false })
    if (data) setLogs(data)
  }

  const handleDelete = async () => {
    if (selected.length === 0) return
    await supabase.from('logs').delete().in('id', selected)
    setSelected([])
    fetchLogs()
  }

  const toggleSelect = (id: string) => {
    setSelected(prev => prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id])
  }

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold">로그 기록</h2>
        <div className="flex gap-2">
          {selected.length > 0 && (
            <button onClick={handleDelete} className="flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-sm">
              <Trash2 size={14} /> {selected.length}개 삭제
            </button>
          )}
          {logs.length > 0 && (
            <button onClick={async () => {
              await supabase.from('logs').delete().neq('id', '00000000-0000-0000-0000-000000000000')
              setSelected([])
              fetchLogs()
            }} className="flex items-center gap-1 bg-red-800 hover:bg-red-900 text-white px-3 py-1.5 rounded-lg text-sm">
              <Trash2 size={14} /> 전체 삭제
            </button>
          )}
        </div>
      </div>
      <div className="space-y-2">
        {logs.map((log) => (
          <div
            key={log.id}
            onClick={() => toggleSelect(log.id)}
            className={`flex items-start gap-3 p-3 rounded-lg cursor-pointer transition ${
              selected.includes(log.id) ? 'bg-red-600/20 border border-red-600/50' : darkMode ? 'bg-gray-900 hover:bg-gray-800' : 'bg-white hover:bg-gray-50'
            }`}
          >
            <input type="checkbox" checked={selected.includes(log.id)} onChange={() => toggleSelect(log.id)} className="mt-1" />
            <div className="flex-1">
              <p className="text-sm font-medium">{log.action}</p>
              <p className="text-xs text-gray-400">{log.detail}</p>
              <p className="text-xs text-gray-500 mt-1">{log.created_by && <span className="text-blue-400 mr-2">@{log.created_by}</span>}{new Date(log.created_at).toLocaleString('ko-KR')}</p>
            </div>
          </div>
        ))}
        {logs.length === 0 && <p className="text-center text-gray-400 py-10">로그가 없어요</p>}
      </div>
    </div>
  )
}
function UsersTab({ darkMode }: { darkMode: boolean }) {
  const [users, setUsers] = useState<any[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<any>(null)
  const [form, setForm] = useState({ username: '', password: '', role: 'streamer' })

  useEffect(() => { fetchUsers() }, [])

  const fetchUsers = async () => {
    const { data } = await supabase.from('users').select('*').order('created_at', { ascending: false })
    if (data) setUsers(data)
  }

  const handleSave = async () => {
    if (!form.username.trim() || !form.password.trim()) return
    if (editTarget) {
      await supabase.from('users').update(form).eq('id', editTarget.id)
    } else {
      await supabase.from('users').insert(form)
    }
    setForm({ username: '', password: '', role: 'streamer' })
    setEditTarget(null)
    setShowForm(false)
    fetchUsers()
  }

  const handleEdit = (user: any) => {
    setEditTarget(user)
    setForm({ username: user.username, password: user.password, role: user.role })
    setShowForm(true)
  }

  const handleDelete = async (id: string, username: string) => {
    if (!confirm(`${username}을(를) 삭제할까요?`)) return
    await supabase.from('users').delete().eq('id', id)
    fetchUsers()
  }

  const roleLabel: Record<string, string> = { streamer: '스트리머', manager: '매니저', admin: '관리자' }
  const roleBadge: Record<string, string> = { streamer: 'bg-blue-600/20 text-blue-400', manager: 'bg-purple-600/20 text-purple-400', admin: 'bg-red-600/20 text-red-400' }

  return (
    <div className="max-w-lg">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold">사용자 관리</h2>
        <button onClick={() => { setShowForm(!showForm); setEditTarget(null); setForm({ username: '', password: '', role: 'streamer' }) }} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ 추가</button>
      </div>

      {showForm && (
        <div className={`${darkMode ? 'bg-gray-900' : 'bg-gray-100'} rounded-xl p-4 mb-4`}>
          <div className="flex flex-col gap-3 mb-3">
            <input placeholder="닉네임 *" value={form.username} onChange={e => setForm({...form, username: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${darkMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'}`} />
            <input type="password" placeholder="비밀번호 *" value={form.password} onChange={e => setForm({...form, password: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${darkMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'}`} />
            <select value={form.role} onChange={e => setForm({...form, role: e.target.value})} className={`rounded-lg px-3 py-2 text-sm outline-none ${darkMode ? 'bg-gray-800 text-white' : 'bg-white text-gray-900'}`}>
              <option value="streamer">스트리머</option>
              <option value="manager">매니저</option>
              <option value="admin">관리자</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button onClick={handleSave} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">{editTarget ? '수정' : '저장'}</button>
            <button onClick={() => { setShowForm(false); setEditTarget(null) }} className={`flex-1 py-2 rounded-lg text-sm ${darkMode ? 'bg-gray-800 hover:bg-gray-700' : 'bg-gray-200 hover:bg-gray-300'}`}>취소</button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {users.map(user => (
          <div key={user.id} className={`flex items-center justify-between p-3 rounded-xl ${darkMode ? 'bg-gray-900' : 'bg-white'}`}>
            <div className="flex items-center gap-3">
              <span className="font-medium text-sm">{user.username}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${roleBadge[user.role] || roleBadge.streamer}`}>{roleLabel[user.role] || user.role}</span>
            </div>
            <div className="flex gap-2">
              <button onClick={() => handleEdit(user)} className="text-blue-400 hover:text-blue-300 text-xs">수정</button>
              <button onClick={() => handleDelete(user.id, user.username)} className="text-red-400 hover:text-red-300 text-xs">삭제</button>
            </div>
          </div>
        ))}
        {users.length === 0 && <p className="text-center text-gray-400 py-10">등록된 사용자가 없어요</p>}
      </div>
    </div>
  )
}

function GuidesTab({ darkMode }: { darkMode: boolean }) {
  const tabKeys = [
    { key: 'schedule', label: '📅 일정' },
    { key: 'gaenban', label: '📋 갠방' },
    { key: 'sunicon', label: '🎮 수니콘' },
    { key: 'promise', label: '🎯 약속플' },
    { key: 'requests', label: '🎨 팬프/소통' },
  ]
  const [selected, setSelected] = useState(tabKeys[0].key)
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    fetchGuide(selected)
  }, [selected])

  const fetchGuide = async (tab: string) => {
    const { data } = await supabase.from('tab_guides').select('content').eq('tab', tab).single()
    if (data) setContent(data.content || '')
    else setContent('')
  }

  const handleSave = async () => {
    setLoading(true)
    const { data: existing } = await supabase.from('tab_guides').select('id').eq('tab', selected).single()
    if (existing) {
      await supabase.from('tab_guides').update({ content, updated_at: new Date().toISOString() }).eq('tab', selected)
    } else {
      await supabase.from('tab_guides').insert({ tab: selected, content })
    }
    setSuccess(true)
    setTimeout(() => setSuccess(false), 3000)
    setLoading(false)
  }

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-bold mb-4">가이드 관리</h2>
      <div className="flex flex-wrap gap-2 mb-4">
        {tabKeys.map(t => (
          <button
            key={t.key}
            onClick={() => setSelected(t.key)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
              selected === t.key ? 'bg-blue-600 text-white' : darkMode ? 'bg-gray-800 text-gray-400' : 'bg-gray-200 text-gray-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500 mb-2">줄바꿈은 \n 으로 입력하지 말고 Enter로 직접 줄바꿈하세요</p>
      <textarea
        value={content}
        onChange={e => setContent(e.target.value)}
        rows={12}
        placeholder="가이드 내용을 입력하세요..."
        className={`w-full rounded-lg px-4 py-3 mb-3 outline-none resize-none text-sm ${darkMode ? 'bg-gray-800 text-white' : 'bg-gray-100 text-gray-900'}`}
      />
      {success && <p className="text-green-400 text-sm mb-3">✅ 저장됐어요!</p>}
      <button onClick={handleSave} disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm font-medium">
        저장
      </button>
    </div>
  )
}

function BackupTab({ darkMode }: { darkMode: boolean }) {
  const [loading, setLoading] = useState<string | null>(null)
  const [filterSeason, setFilterSeason] = useState('')
  const [filterRound, setFilterRound] = useState('')
  const [seasonList, setSeasonList] = useState<string[]>([])
  const [roundList, setRoundList] = useState<number[]>([])

  useEffect(() => {
    supabase.from('sunicon').select('season, round').then(({ data }) => {
      if (data) {
        const seasons = Array.from(new Set(data.map((d: any) => d.season))) as string[]
        setSeasonList(seasons)
      }
    })
  }, [])

  useEffect(() => {
    if (filterSeason) {
      supabase.from('sunicon').select('round').eq('season', filterSeason).then(({ data }) => {
        if (data) {
          const rounds = Array.from(new Set(data.map((d: any) => d.round))) as number[]
          setRoundList(rounds.sort((a, b) => a - b))
        }
      })
    } else {
      setRoundList([])
      setFilterRound('')
    }
  }, [filterSeason])

  const downloadExcel = async (type: string) => {
    setLoading(type)
    try {
      const XLSX = await import('xlsx')

      const wb = XLSX.utils.book_new()

      // 갠방
      if (type === 'all' || type === 'gaenban') {
        const { data } = await supabase.from('gaenban').select('*').order('year').order('month').order('day', { nullsFirst: false })
        if (data && data.length > 0) {
          const rows = data.map(i => ({
            '년도': i.year,
            '월': i.month,
            '일': i.day || '',
            '닉네임': i.nickname,
            'SOOP ID': i.soop_id,
            '메모': i.memo || '',
            '완료여부': i.done ? '완료' : '미완료',
            '등록일': new Date(i.created_at).toLocaleDateString('ko-KR'),
          }))
          const ws = XLSX.utils.json_to_sheet(rows)
          ws['!cols'] = [{ wch: 8 }, { wch: 6 }, { wch: 6 }, { wch: 14 }, { wch: 16 }, { wch: 20 }, { wch: 8 }, { wch: 14 }]
          XLSX.utils.book_append_sheet(wb, ws, '갠방')
        }
      }

      // 수니콘
      if (type === 'all' || type === 'sunicon') {
        let query = supabase.from('sunicon').select('*').order('season').order('round')
        if (filterSeason) query = query.eq('season', filterSeason)
        if (filterRound) query = query.eq('round', Number(filterRound))
        const { data } = await query
        if (data && data.length > 0) {
          const rows = data.map(i => ({
            '시즌': i.season,
            '회차': i.round,
            '닉네임': i.nickname,
            'SOOP ID': i.soop_id,
            '플갯수': i.play_count || 0,
            '약속플': i.promise_play_count || 0,
            '방셀': i.bangsel_detail || '',
            '방셀완료': i.bangsel_done ? '완료' : '',
            '역팬': i.yeokfan_detail || '',
            '역팬완료': i.yeokfan_done ? '완료' : '',
            '메모': i.memo || '',
            '완료여부': i.done ? '완료' : '미완료',
          }))
          const ws = XLSX.utils.json_to_sheet(rows)
          ws['!cols'] = [{ wch: 8 }, { wch: 6 }, { wch: 14 }, { wch: 16 }, { wch: 8 }, { wch: 8 }, { wch: 12 }, { wch: 8 }, { wch: 12 }, { wch: 8 }, { wch: 20 }, { wch: 8 }]
          XLSX.utils.book_append_sheet(wb, ws, '수니콘')
        }
      }

      // 약속플
      if (type === 'all' || type === 'promise') {
        let query = supabase.from('sunicon_promise').select('*').order('season').order('round').order('date', { nullsFirst: false })
        if (filterSeason) query = query.eq('season', filterSeason)
        if (filterRound) query = query.eq('round', Number(filterRound))
        const { data } = await query
        if (data && data.length > 0) {
          const rows = data.map(i => ({
            '시즌': i.season,
            '회차': i.round,
            '날짜': i.date ? `${Number(i.date.slice(5,7))}/${Number(i.date.slice(8,10))}` : '',
            '닉네임': i.nickname,
            'SOOP ID': i.soop_id,
            '플갯수': i.play_count || 0,
            '저금통': i.piggybank ? 'O' : 'X',
            '종류': i.kind || '',
            '메모': i.content || '',
            '블랙리스트': i.blacklist !== 'none' ? i.blacklist : '',
          }))
          const ws = XLSX.utils.json_to_sheet(rows)
          ws['!cols'] = [{ wch: 8 }, { wch: 6 }, { wch: 8 }, { wch: 14 }, { wch: 16 }, { wch: 8 }, { wch: 8 }, { wch: 10 }, { wch: 20 }, { wch: 10 }]
          XLSX.utils.book_append_sheet(wb, ws, '약속플')
        }
      }

      // 도파민
      if (type === 'all' || type === 'dopamine') {
        let query = supabase.from('dopamine').select('*').order('sunicon_season').order('sunicon_round')
        if (filterSeason) query = query.eq('sunicon_season', filterSeason)
        if (filterRound) query = query.eq('sunicon_round', Number(filterRound))
        const { data } = await query
        if (data && data.length > 0) {
          const rows = data.map(i => ({
            '시즌': i.sunicon_season,
            '회차': i.sunicon_round,
            '날짜': i.date ? `${Number(i.date.slice(5,7))}/${Number(i.date.slice(8,10))}` : '',
            '닉네임': i.nickname,
            'SOOP ID': i.soop_id,
            '숙제': i.homework || '',
            '메모': i.memo || '',
            '상태': i.status === 'complete' ? '완료' : '미완료',
          }))
          const ws = XLSX.utils.json_to_sheet(rows)
          ws['!cols'] = [{ wch: 8 }, { wch: 6 }, { wch: 8 }, { wch: 14 }, { wch: 16 }, { wch: 10 }, { wch: 20 }, { wch: 8 }]
          XLSX.utils.book_append_sheet(wb, ws, '도파민')
        }
      }

      // 팬프요청
      if (type === 'all' || type === 'requests') {
        let query = supabase.from('requests').select('*').order('season').order('round')
        if (filterSeason) query = query.eq('season', filterSeason)
        if (filterRound) query = query.eq('round', Number(filterRound))
        const { data } = await query
        if (data && data.length > 0) {
          const rows = data.map(i => ({
            '시즌': i.season,
            '회차': i.round,
            '닉네임': i.nickname,
            '팬프로필': i.fanp ? 'O' : '',
            '상단배너': i.top_banner ? 'O' : '',
            '하단배너': i.bottom_banner ? 'O' : '',
            '신청이름': i.request_name || '',
            '메모': i.memo || '',
          }))
          const ws = XLSX.utils.json_to_sheet(rows)
          ws['!cols'] = [{ wch: 8 }, { wch: 6 }, { wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 16 }, { wch: 20 }]
          XLSX.utils.book_append_sheet(wb, ws, '팬프요청')
        }
      }

      if (wb.SheetNames.length === 0) {
        alert('다운로드할 데이터가 없어요')
        setLoading(null)
        return
      }

      const today = new Date().toISOString().slice(0, 10)
      const suffix = filterSeason ? `_${filterSeason}${filterRound ? `_${filterRound}회` : ''}` : ''
      XLSX.writeFile(wb, `숙제해율_백업${suffix}_${today}.xlsx`)
    } catch (e) {
      alert('다운로드 중 오류가 발생했어요')
      console.error(e)
    }
    setLoading(null)
  }

  const dm = darkMode
  const card = dm ? 'bg-gray-900' : 'bg-gray-100'
  const input = dm ? 'bg-gray-800 text-white' : 'bg-white border border-gray-300 text-gray-900'
  const btn = dm ? 'bg-gray-800 hover:bg-gray-700 text-gray-300' : 'bg-gray-200 hover:bg-gray-300 text-gray-700'

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-bold mb-1">데이터 백업</h2>
      <p className={`text-xs mb-6 ${dm ? 'text-gray-400' : 'text-gray-500'}`}> 엑셀 파일로 다운로드해요. 구글 시트에서 열 수 있어요.</p>

      {/* 시즌/회차 필터 */}
      <div className={`rounded-xl p-4 mb-6 ${card}`}>
        <p className="text-sm font-medium mb-3">🔍 시즌/회차 필터 (선택)</p>
        <div className="flex gap-2 mb-2">
          <select value={filterSeason} onChange={e => { setFilterSeason(e.target.value); setFilterRound('') }} className={`flex-1 rounded-lg px-3 py-2 text-sm outline-none ${input}`}>
            <option value="">전체 시즌</option>
            {seasonList.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={filterRound} onChange={e => setFilterRound(e.target.value)} disabled={!filterSeason} className={`flex-1 rounded-lg px-3 py-2 text-sm outline-none ${input} disabled:opacity-50`}>
            <option value="">전체 회차</option>
            {roundList.map(r => <option key={r} value={r}>{r}회</option>)}
          </select>
        </div>
        {filterSeason && <p className={`text-xs ${dm ? 'text-blue-400' : 'text-blue-600'}`}>✓ {filterSeason}{filterRound ? ` ${filterRound}회차` : ' 전체 회차'} 기준으로 다운로드돼요</p>}
      </div>

      {/* 전체 백업 */}
      <div className={`rounded-xl p-4 mb-4 ${card}`}>
        <p className="text-sm font-medium mb-1">📦 전체 백업</p>
        <p className={`text-xs mb-3 ${dm ? 'text-gray-400' : 'text-gray-500'}`}>갠방 · 수니콘 · 약속플 · 도파민 · 팬프요청 시트 포함</p>
        <button onClick={() => downloadExcel('all')} disabled={loading === 'all'} className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2.5 rounded-lg text-sm font-medium flex items-center justify-center gap-2">
          {loading === 'all' ? '⏳ 다운로드 중...' : '⬇️ 전체 엑셀 다운로드'}
        </button>
      </div>

      {/* 개별 백업 */}
      <div className={`rounded-xl p-4 ${card}`}>
        <p className="text-sm font-medium mb-3">📄 개별 다운로드</p>
        <div className="flex flex-col gap-2">
          {[
            { id: 'gaenban', label: '갠방 숙제' },
            { id: 'sunicon', label: '수니콘 숙제' },
            { id: 'promise', label: '약속플 목록' },
            { id: 'dopamine', label: '도파민 숙제' },
            { id: 'requests', label: '팬프요청' },
          ].map(({ id, label }) => (
            <button key={id} onClick={() => downloadExcel(id)} disabled={loading === id} className={`w-full py-2 rounded-lg text-sm flex items-center justify-center gap-2 disabled:opacity-50 ${btn}`}>
              {loading === id ? '⏳ 다운로드 중...' : `${label} 다운로드`}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function TabManageTab({ darkMode }: { darkMode: boolean }) {
  const tabDefs = [
    { id: 'gaenban', label: '갠방', desc: '갠방 숙제 관리 탭' },
    { id: 'sunicon', label: '수니콘', desc: '수니콘 숙제 탭' },
    { id: 'dopamine', label: '도파민', desc: '도파민 숙제 탭' },
    { id: 'promise', label: '약속플', desc: '약속플 목록 탭' },
    { id: 'requests', label: '팬프요청', desc: '팬프 요청 관리 탭' },
    { id: 'talk', label: 'Talk 채팅', desc: '스트리머 페이지 채팅 버튼' },
  ]
  const [visibility, setVisibility] = useState<Record<string, boolean>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<string | null>(null)

  useEffect(() => {
    fetchVisibility()
  }, [])

  const fetchVisibility = async () => {
    const { data } = await supabase.from('tab_visibility').select('*')
    if (data) {
      const map: Record<string, boolean> = {}
      data.forEach((r: any) => { map[r.tab_id] = r.visible })
      setVisibility(map)
    }
    setLoading(false)
  }

  const handleToggle = async (tabId: string) => {
    const next = !visibility[tabId]
    setSaving(tabId)
    await supabase.from('tab_visibility').upsert({ tab_id: tabId, visible: next, updated_at: new Date().toISOString() })
    setVisibility(prev => ({ ...prev, [tabId]: next }))
    setSaving(null)
  }

  const dm = darkMode
  const card = dm ? 'bg-gray-900' : 'bg-gray-100'

  return (
    <div className="max-w-lg">
      <h2 className="text-lg font-bold mb-1">탭 관리</h2>
      <p className={`text-xs mb-6 ${dm ? 'text-gray-400' : 'text-gray-500'}`}>스트리머 대시보드에서 탭을 숨기거나 다시 보이게 할 수 있어요.</p>
      {loading ? (
        <p className="text-gray-400 text-sm">불러오는 중...</p>
      ) : (
        <div className="space-y-3">
          {tabDefs.map(tab => {
            const isVisible = visibility[tab.id] !== false
            return (
              <div key={tab.id} className={`flex items-center justify-between p-4 rounded-xl ${card}`}>
                <div>
                  <p className="font-medium text-sm">{tab.label}</p>
                  <p className={`text-xs mt-0.5 ${dm ? 'text-gray-400' : 'text-gray-500'}`}>{tab.desc}</p>
                </div>
                <button
                  onClick={() => handleToggle(tab.id)}
                  disabled={saving === tab.id}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition disabled:opacity-50 ${
                    isVisible ? 'bg-green-600 hover:bg-green-700 text-white' : 'bg-gray-600 hover:bg-gray-500 text-white'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${isVisible ? 'bg-green-300' : 'bg-gray-400'}`} />
                  {saving === tab.id ? '...' : isVisible ? '표시중' : '숨김'}
                </button>
              </div>
            )
          })}
        </div>
      )}
      <p className={`text-xs mt-4 ${dm ? 'text-gray-500' : 'text-gray-400'}`}>* 변경사항은 스트리머 대시보드 새로고침 시 반영돼요.</p>
    </div>
  )
}