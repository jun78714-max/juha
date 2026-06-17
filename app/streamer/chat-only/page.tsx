'use client'

import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'

export default function ChatOnlyPage() {
  const [nickname, setNickname] = useState('')
  const [nicknameSet, setNicknameSet] = useState(false)
  const [messages, setMessages] = useState<any[]>([])
  const [content, setContent] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [showChat, setShowChat] = useState(true)
  const msgContainerRef = useRef<HTMLDivElement>(null)
  const isAtBottomRef = useRef(true)
  const fileRef = useRef<HTMLInputElement>(null)
  const nicknameRef = useRef('')

  useEffect(() => {
    const saved = sessionStorage.getItem('chat_guest_nickname')
    if (saved) {
      setNickname(saved)
      nicknameRef.current = saved
      setNicknameSet(true)
    }
    return () => { sessionStorage.removeItem('chat_guest_nickname') }
  }, [])

  useEffect(() => {
    if (!nicknameSet) return
    fetchMessages()
    const channelId = 'chat-guest-' + Math.random().toString(36).slice(2)
    const channel = supabase.channel(channelId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'chat_guest_messages' }, async () => {
        await fetchMessages()
      })
      .subscribe()

    const handleUnload = () => {
      const nick = nicknameRef.current
      if (nick) {
        supabase.from('chat_guest_messages').delete().eq('sender', nick).then(() => {})
        supabase.from('chat_guest_messages').delete().eq('sender', '관리자').eq('target', nick).then(() => {})
        sessionStorage.removeItem('chat_guest_nickname')
        nicknameRef.current = ''
      }
    }

    window.addEventListener('beforeunload', handleUnload)
    return () => {
      supabase.removeChannel(channel)
      window.removeEventListener('beforeunload', handleUnload)
      handleUnload()
    }
  }, [nicknameSet])

  useEffect(() => {
    if (msgContainerRef.current) {
      msgContainerRef.current.scrollTop = msgContainerRef.current.scrollHeight
    }
  }, [messages])

  useEffect(() => {
    const container = msgContainerRef.current
    if (!container) return
    const handleScroll = () => {
      isAtBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < 50
    }
    container.addEventListener('scroll', handleScroll)
    return () => container.removeEventListener('scroll', handleScroll)
  }, [nicknameSet, showChat])

  const fetchMessages = async () => {
    const nick = nicknameRef.current
    if (!nick) return
    const { data } = await supabase.from('chat_guest_messages').select('*')
      .or(`sender.eq.${nick},and(sender.eq.관리자,target.eq.${nick})`)
      .order('created_at', { ascending: true })
    if (data) setMessages(data)
  }

  const handleSetNickname = () => {
    if (!nickname.trim()) return
    sessionStorage.setItem('chat_guest_nickname', nickname.trim())
    nicknameRef.current = nickname.trim()
    setNicknameSet(true)
  }

  const handleSend = async () => {
    if (!content.trim() && !file) return
    let fileUrl = null; let fileName = null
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
    await supabase.from('chat_guest_messages').insert({
      sender: nicknameRef.current,
      content: content || '',
      file_url: fileUrl,
      file_name: fileName,
      target: '관리자'
    })
    setContent('')
    setFile(null)
    await fetchMessages()
  }

  if (!nicknameSet) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center px-4">
        <div className="bg-gray-900 rounded-2xl p-6 w-full max-w-sm shadow-xl">
          <h2 className="text-white text-lg font-bold mb-4">닉네임 설정</h2>
          <input
            value={nickname}
            onChange={e => setNickname(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSetNickname()}
            placeholder="닉네임을 입력하세요"
            className="w-full bg-gray-800 text-white rounded-lg px-4 py-3 outline-none mb-3"
          />
          <button onClick={handleSetNickname} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg font-medium">
            입장
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="h-screen bg-gray-950 flex flex-col px-4 py-4">
      <div className="w-full max-w-sm mx-auto flex flex-col h-full" style={{ minHeight: 0 }}>
        <div className="flex justify-end mb-2 flex-shrink-0">
          <button
            onClick={() => setShowChat(!showChat)}
            className="bg-gray-800 hover:bg-gray-700 text-white px-4 py-2 rounded-lg text-sm"
          >
            {showChat ? '채팅 닫기' : '채팅 열기'}
          </button>
        </div>

        {showChat && (
          <div className="bg-gray-900 rounded-2xl shadow-xl flex flex-col overflow-hidden" style={{ height: 'calc(100% - 48px)' }}>
            <div className="px-4 py-3 border-b border-gray-700 flex-shrink-0">
              <span className="text-white font-bold text-sm">💬 TALK</span>
            </div>
            <div ref={msgContainerRef} className="flex-1 overflow-y-auto p-3" style={{ minHeight: 0 }}>
              {messages.length === 0 && <p className="text-center text-gray-400 text-sm mt-10">아직 메시지가 없어요</p>}
              {messages.map(msg => (
                <div key={msg.id} className={`mb-2 flex ${msg.sender === '관리자' ? 'justify-start' : 'justify-end'}`}>
                  <div className={`px-3 py-2 rounded-2xl text-sm max-w-[220px] ${msg.sender === '관리자' ? 'bg-gray-700 text-white' : 'bg-blue-600 text-white'}`}>
                    <p className="text-xs opacity-60 mb-0.5">{msg.sender}</p>
                    {msg.content && <p>{msg.content}</p>}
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
              ))}
            </div>
            {file && (
              <div className="flex items-center gap-2 px-3 py-1.5 text-xs bg-gray-800 border-t border-gray-700 flex-shrink-0">
                <span className="text-gray-300">📎 {file.name}</span>
                <button onClick={() => setFile(null)} className="text-red-400 ml-auto">✕</button>
              </div>
            )}
            <div className="flex gap-2 px-3 py-3 border-t border-gray-700 flex-shrink-0">
              <button onClick={() => fileRef.current?.click()} className="px-2 py-2 rounded-lg text-sm bg-gray-800 hover:bg-gray-700 text-white">📎</button>
              <input ref={fileRef} type="file" className="hidden" onChange={e => setFile(e.target.files?.[0] || null)} />
              <input
                value={content}
                onChange={e => setContent(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSend()}
                placeholder="메시지 입력..."
                className="flex-1 bg-gray-800 text-white rounded-lg px-3 py-2 outline-none text-sm"
              />
              <button onClick={handleSend} className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-sm whitespace-nowrap">전송</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}