import { useEffect, useMemo, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'liveweb_tor_v1'
const VIEWER_KEY = 'liveweb_viewer_v1'

const makeId = () => {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID()
  }
  return `id_${Date.now()}_${Math.random().toString(16).slice(2)}`
}

const randomCode = (length = 8) => {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  let output = ''
  for (let i = 0; i < length; i += 1) {
    output += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return output
}

const makeDefaultData = () => {
  const eventId = makeId()
  return {
    adminPin: '2468',
    activeEventId: eventId,
    events: [
      {
        id: eventId,
        title: 'ถ่ายทอดสดกิจกรรมพิเศษ',
        description:
          'ระบบถ่ายทอดสดที่ควบคุมสิทธิ์ด้วยรหัสผ่านแบบใช้ครั้งเดียว พร้อมสถิติและการจัดการผ่านหลังบ้าน',
        schedule: '2026-02-28 19:00',
        status: 'offline',
        streamUrl: '',
        streamType: 'hls',
        posterUrl: '',
        rtmpIngestUrl: 'rtmp://your-server/live',
        streamKey: 'live_event_key'
      }
    ],
    accessCodes: []
  }
}

const loadData = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return makeDefaultData()
    const parsed = JSON.parse(raw)
    if (!parsed?.events?.length) return makeDefaultData()
    return parsed
  } catch {
    return makeDefaultData()
  }
}

const loadViewer = () => {
  try {
    const raw = localStorage.getItem(VIEWER_KEY)
    if (!raw) return null
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function App() {
  const [data, setData] = useState(loadData)
  const [viewer, setViewer] = useState(loadViewer)
  const [mode, setMode] = useState('viewer')
  const [adminUnlocked, setAdminUnlocked] = useState(false)
  const [adminPinInput, setAdminPinInput] = useState('')
  const [codeInput, setCodeInput] = useState('')
  const [codeMessage, setCodeMessage] = useState(null)
  const [bulkCount, setBulkCount] = useState(50)
  const [bulkPrefix, setBulkPrefix] = useState('LIVE')
  const [codeSearch, setCodeSearch] = useState('')
  const [selectedEventId, setSelectedEventId] = useState(data.activeEventId)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  }, [data])

  useEffect(() => {
    if (viewer) {
      localStorage.setItem(VIEWER_KEY, JSON.stringify(viewer))
    } else {
      localStorage.removeItem(VIEWER_KEY)
    }
  }, [viewer])

  useEffect(() => {
    if (!data.events.find((event) => event.id === selectedEventId)) {
      setSelectedEventId(data.activeEventId)
    }
  }, [data, selectedEventId])

  const activeEvent = useMemo(() => {
    return data.events.find((event) => event.id === data.activeEventId) || data.events[0]
  }, [data])

  const editingEvent = useMemo(() => {
    return data.events.find((event) => event.id === selectedEventId) || data.events[0]
  }, [data, selectedEventId])

  const hasAccess = viewer && activeEvent && viewer.eventId === activeEvent.id

  const eventCodes = useMemo(() => {
    return data.accessCodes.filter((code) => code.eventId === selectedEventId)
  }, [data.accessCodes, selectedEventId])

  const stats = useMemo(() => {
    const total = eventCodes.length
    const used = eventCodes.filter((code) => code.status === 'used').length
    const disabled = eventCodes.filter((code) => code.status === 'disabled').length
    const unused = total - used - disabled
    return { total, used, disabled, unused }
  }, [eventCodes])

  const filteredCodes = useMemo(() => {
    if (!codeSearch.trim()) return eventCodes
    const term = codeSearch.trim().toUpperCase()
    return eventCodes.filter((code) => code.code.includes(term))
  }, [eventCodes, codeSearch])

  const updateEventField = (id, field, value) => {
    setData((prev) => ({
      ...prev,
      events: prev.events.map((event) =>
        event.id === id
          ? {
              ...event,
              [field]: value
            }
          : event
      )
    }))
  }

  const handleCreateEvent = (event) => {
    event.preventDefault()
    const form = new FormData(event.target)
    const newEvent = {
      id: makeId(),
      title: form.get('title')?.toString() || 'กิจกรรมใหม่',
      description: form.get('description')?.toString() || '',
      schedule: form.get('schedule')?.toString() || '',
      status: form.get('status')?.toString() || 'offline',
      streamUrl: form.get('streamUrl')?.toString() || '',
      streamType: form.get('streamType')?.toString() || 'hls',
      posterUrl: form.get('posterUrl')?.toString() || '',
      rtmpIngestUrl: form.get('rtmpIngestUrl')?.toString() || '',
      streamKey: form.get('streamKey')?.toString() || ''
    }

    setData((prev) => ({
      ...prev,
      events: [newEvent, ...prev.events],
      activeEventId: newEvent.id
    }))

    setSelectedEventId(newEvent.id)
    event.target.reset()
  }

  const handleDeleteEvent = (id) => {
    setData((prev) => {
      if (prev.events.length <= 1) return prev
      const nextEvents = prev.events.filter((event) => event.id !== id)
      const nextActiveId =
        prev.activeEventId === id ? nextEvents[0]?.id || null : prev.activeEventId
      return {
        ...prev,
        events: nextEvents,
        activeEventId: nextActiveId,
        accessCodes: prev.accessCodes.filter((code) => code.eventId !== id)
      }
    })
  }

  const handleSetActiveEvent = (id) => {
    setData((prev) => ({
      ...prev,
      activeEventId: id
    }))
  }

  const handleBulkGenerate = () => {
    if (!selectedEventId) return
    const safeCount = Math.min(500, Math.max(1, Number.isFinite(bulkCount) ? bulkCount : 1))
    const trimmedPrefix = bulkPrefix.trim().toUpperCase()
    const existing = new Set(data.accessCodes.map((code) => code.code))
    const createdAt = new Date().toISOString()
    const newCodes = []

    for (let i = 0; i < safeCount; i += 1) {
      let next = ''
      let guard = 0
      while (!next || existing.has(next)) {
        const base = randomCode(8)
        next = trimmedPrefix ? `${trimmedPrefix}-${base}` : base
        guard += 1
        if (guard > 5000) break
      }
      existing.add(next)
      newCodes.push({
        id: makeId(),
        code: next,
        eventId: selectedEventId,
        status: 'unused',
        createdAt,
        usedAt: null
      })
    }

    setData((prev) => ({
      ...prev,
      accessCodes: [...newCodes, ...prev.accessCodes]
    }))
  }

  const handleCodeStatus = (id, status) => {
    setData((prev) => ({
      ...prev,
      accessCodes: prev.accessCodes.map((code) =>
        code.id === id
          ? {
              ...code,
              status
            }
          : code
      )
    }))
  }

  const handleValidateCode = (event) => {
    event.preventDefault()
    if (!activeEvent) return
    const normalized = codeInput.trim().replace(/\s+/g, '').toUpperCase()
    if (!normalized) {
      setCodeMessage({ type: 'error', text: 'กรุณากรอกรหัสผ่านก่อนเข้าชม' })
      return
    }
    const matched = data.accessCodes.find(
      (code) => code.eventId === activeEvent.id && code.code === normalized
    )
    if (!matched) {
      setCodeMessage({ type: 'error', text: 'ไม่พบรหัสผ่านนี้ในระบบ' })
      return
    }
    if (matched.status === 'disabled') {
      setCodeMessage({ type: 'error', text: 'รหัสนี้ถูกปิดการใช้งานแล้ว' })
      return
    }
    if (matched.status === 'used') {
      setCodeMessage({ type: 'error', text: 'รหัสนี้ถูกใช้งานไปแล้ว' })
      return
    }

    const usedAt = new Date().toISOString()
    setData((prev) => ({
      ...prev,
      accessCodes: prev.accessCodes.map((code) =>
        code.id === matched.id
          ? {
              ...code,
              status: 'used',
              usedAt
            }
          : code
      )
    }))

    setViewer({ eventId: activeEvent.id, code: normalized, grantedAt: usedAt })
    setCodeMessage({ type: 'success', text: 'ยืนยันสิทธิ์สำเร็จ สามารถรับชมได้ทันที' })
    setCodeInput('')
  }

  const handleAdminUnlock = (event) => {
    event.preventDefault()
    if (adminPinInput.trim() === data.adminPin) {
      setAdminUnlocked(true)
      setAdminPinInput('')
    }
  }

  const handleResetDemo = () => {
    const next = makeDefaultData()
    setData(next)
    setViewer(null)
    setAdminUnlocked(false)
    setSelectedEventId(next.activeEventId)
  }

  const copyUnusedCodes = async () => {
    const lines = eventCodes
      .filter((code) => code.status === 'unused')
      .map((code) => code.code)
      .join('\n')
    try {
      await navigator.clipboard.writeText(lines)
    } catch {
      // ignore clipboard failures
    }
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">LW</span>
          <div>
            <p className="brand-title">Live Web Studio</p>
            <p className="brand-subtitle">ระบบถ่ายทอดสดพร้อมรหัสผ่านใช้ครั้งเดียว</p>
          </div>
        </div>
        <nav className="nav">
          <button
            className={`nav-btn ${mode === 'viewer' ? 'active' : ''}`}
            onClick={() => setMode('viewer')}
          >
            โหมดผู้ชม
          </button>
          <button
            className={`nav-btn ${mode === 'admin' ? 'active' : ''}`}
            onClick={() => setMode('admin')}
          >
            หลังบ้านผู้ดูแล
          </button>
        </nav>
      </header>

      {mode === 'viewer' ? (
        <main className="shell viewer-shell">
          <section className="hero-card">
            <div className="hero-header">
              <div>
                <p className="eyebrow">Live Streaming Event</p>
                <h1>{activeEvent?.title || 'ยังไม่มีรายการถ่ายทอดสด'}</h1>
                <p className="lead">{activeEvent?.description}</p>
              </div>
              <div className="status-pill" data-status={activeEvent?.status || 'offline'}>
                <span className="dot" />
                {activeEvent?.status === 'live' ? 'LIVE' : 'OFFLINE'}
              </div>
            </div>
            <div className="hero-meta">
              <div>
                <p className="meta-label">กำหนดการ</p>
                <p className="meta-value">{activeEvent?.schedule || 'ยังไม่กำหนดเวลา'}</p>
              </div>
              <div>
                <p className="meta-label">รูปแบบสตรีม</p>
                <p className="meta-value">
                  {activeEvent?.streamType === 'hls' ? 'HLS ผ่านเว็บ' : 'MP4/URL'}
                </p>
              </div>
              <div>
                <p className="meta-label">สถานะสิทธิ์</p>
                <p className="meta-value">{hasAccess ? 'ยืนยันสิทธิ์แล้ว' : 'ยังไม่ยืนยัน'}</p>
              </div>
            </div>
            <div className="player-card">
              {hasAccess ? (
                activeEvent?.streamUrl ? (
                  <video
                    className="player"
                    controls
                    autoPlay
                    playsInline
                    poster={activeEvent.posterUrl || undefined}
                    src={activeEvent.streamUrl}
                  />
                ) : (
                  <div className="player-placeholder">
                    <p>ยังไม่ได้ตั้งค่า URL สำหรับสตรีม</p>
                    <span>ผู้ดูแลสามารถกำหนดลิงก์ HLS/MP4 ได้ในหลังบ้าน</span>
                  </div>
                )
              ) : (
                <div className="player-locked">
                  <div>
                    <h2>เนื้อหาถูกล็อก</h2>
                    <p>กรอกรหัสผ่านครั้งเดียวเพื่อปลดล็อกการรับชม</p>
                  </div>
                </div>
              )}
            </div>
            {hasAccess && (
              <div className="viewer-tools">
                <p>
                  คุณเข้าชมด้วยรหัส <strong>{viewer.code}</strong> เมื่อ{' '}
                  {new Date(viewer.grantedAt).toLocaleString('th-TH')}
                </p>
                <button className="ghost" onClick={() => setViewer(null)}>
                  ออกจากการรับชม
                </button>
              </div>
            )}
          </section>

          <aside className="access-panel">
            <div className="panel-card">
              <h3>ยืนยันสิทธิ์เข้าชม</h3>
              <p>
                ใช้รหัสผ่านที่ได้รับเพื่อเข้าชมได้เพียง 1 ครั้ง ระบบจะล็อกทันทีเมื่อใช้งานแล้ว
              </p>
              <form className="code-form" onSubmit={handleValidateCode}>
                <label htmlFor="code">Access Code</label>
                <input
                  id="code"
                  type="text"
                  placeholder="เช่น LIVE-8F9K2A"
                  value={codeInput}
                  onChange={(event) => setCodeInput(event.target.value)}
                />
                <button className="primary" type="submit">
                  ตรวจสอบสิทธิ์
                </button>
              </form>
              {codeMessage && (
                <div className={`message ${codeMessage.type}`}>{codeMessage.text}</div>
              )}
            </div>

            <div className="panel-card highlight">
              <h3>สิ่งที่ระบบรองรับ</h3>
              <ul>
                <li>รับสัญญาณ RTMP จาก OBS และแปลงเป็น HLS สำหรับหน้าเว็บ</li>
                <li>รหัสผ่าน 1 สิทธิ์ต่อ 1 ผู้ชม ใช้งานได้ครั้งเดียว</li>
                <li>รองรับผู้ชมจำนวนมากและติดตามสถานะการใช้งานแบบเรียลไทม์</li>
                <li>หลังบ้านสำหรับผู้ดูแลในการจัดการกิจกรรมและรหัสผ่าน</li>
              </ul>
            </div>
          </aside>
        </main>
      ) : (
        <main className="shell admin-shell">
          {!adminUnlocked ? (
            <section className="panel-card admin-login">
              <h2>เข้าสู่ระบบผู้ดูแล</h2>
              <p>กรุณากรอกรหัสผู้ดูแลเพื่อเข้าถึงแดชบอร์ด (ค่าเริ่มต้น 2468)</p>
              <form onSubmit={handleAdminUnlock} className="code-form">
                <label htmlFor="admin-pin">Admin PIN</label>
                <input
                  id="admin-pin"
                  type="password"
                  placeholder="กรอกรหัสผู้ดูแล"
                  value={adminPinInput}
                  onChange={(event) => setAdminPinInput(event.target.value)}
                />
                <button className="primary" type="submit">
                  เข้าสู่ระบบ
                </button>
              </form>
            </section>
          ) : (
            <>
              <section className="admin-overview">
                <div>
                  <p className="eyebrow">Admin Dashboard</p>
                  <h2>ภาพรวมระบบถ่ายทอดสด</h2>
                  <p className="lead">
                    จัดการกิจกรรมถ่ายทอดสด, สถานะ Live, และรหัสผ่านแบบใช้ครั้งเดียวในจุดเดียว
                  </p>
                </div>
                <div className="stats">
                  <div>
                    <span>รหัสทั้งหมด</span>
                    <strong>{stats.total}</strong>
                  </div>
                  <div>
                    <span>ยังไม่ใช้</span>
                    <strong>{stats.unused}</strong>
                  </div>
                  <div>
                    <span>ใช้งานแล้ว</span>
                    <strong>{stats.used}</strong>
                  </div>
                  <div>
                    <span>ปิดการใช้งาน</span>
                    <strong>{stats.disabled}</strong>
                  </div>
                </div>
              </section>

              <section className="admin-grid">
                <div className="panel-card">
                  <h3>สร้างกิจกรรมใหม่</h3>
                  <form className="form-grid" onSubmit={handleCreateEvent}>
                    <input name="title" placeholder="ชื่อกิจกรรม" required />
                    <input name="schedule" placeholder="กำหนดการ เช่น 2026-02-28 19:00" />
                    <textarea name="description" placeholder="รายละเอียดกิจกรรม" rows="3" />
                    <select name="status" defaultValue="offline">
                      <option value="offline">Offline</option>
                      <option value="live">Live</option>
                    </select>
                    <select name="streamType" defaultValue="hls">
                      <option value="hls">HLS</option>
                      <option value="mp4">MP4/URL</option>
                    </select>
                    <input name="streamUrl" placeholder="URL สตรีม (HLS/MP4)" />
                    <input name="posterUrl" placeholder="Poster/ภาพหน้าปก (ถ้ามี)" />
                    <input name="rtmpIngestUrl" placeholder="RTMP Ingest URL" />
                    <input name="streamKey" placeholder="Stream Key" />
                    <button className="primary" type="submit">
                      บันทึกกิจกรรม
                    </button>
                  </form>
                </div>

                <div className="panel-card">
                  <h3>กิจกรรมทั้งหมด</h3>
                  <div className="select-row">
                    <select
                      value={selectedEventId}
                      onChange={(event) => setSelectedEventId(event.target.value)}
                    >
                      {data.events.map((event) => (
                        <option key={event.id} value={event.id}>
                          {event.title}
                        </option>
                      ))}
                    </select>
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => handleSetActiveEvent(selectedEventId)}
                    >
                      ตั้งเป็นรายการถ่ายทอดสดหลัก
                    </button>
                  </div>
                  {editingEvent && (
                    <div className="event-editor">
                      <div className="status-row">
                        <span>สถานะ</span>
                        <div className="toggle">
                          <button
                            className={editingEvent.status === 'live' ? 'active' : ''}
                            type="button"
                            onClick={() => updateEventField(editingEvent.id, 'status', 'live')}
                          >
                            Live
                          </button>
                          <button
                            className={editingEvent.status === 'offline' ? 'active' : ''}
                            type="button"
                            onClick={() => updateEventField(editingEvent.id, 'status', 'offline')}
                          >
                            Offline
                          </button>
                        </div>
                      </div>
                      <label>
                        ชื่อกิจกรรม
                        <input
                          value={editingEvent.title}
                          onChange={(event) =>
                            updateEventField(editingEvent.id, 'title', event.target.value)
                          }
                        />
                      </label>
                      <label>
                        รายละเอียด
                        <textarea
                          rows="3"
                          value={editingEvent.description}
                          onChange={(event) =>
                            updateEventField(editingEvent.id, 'description', event.target.value)
                          }
                        />
                      </label>
                      <label>
                        กำหนดการ
                        <input
                          value={editingEvent.schedule}
                          onChange={(event) =>
                            updateEventField(editingEvent.id, 'schedule', event.target.value)
                          }
                        />
                      </label>
                      <label>
                        Stream URL
                        <input
                          value={editingEvent.streamUrl}
                          onChange={(event) =>
                            updateEventField(editingEvent.id, 'streamUrl', event.target.value)
                          }
                        />
                      </label>
                      <label>
                        Poster URL
                        <input
                          value={editingEvent.posterUrl}
                          onChange={(event) =>
                            updateEventField(editingEvent.id, 'posterUrl', event.target.value)
                          }
                        />
                      </label>
                      <label>
                        RTMP Ingest URL
                        <input
                          value={editingEvent.rtmpIngestUrl}
                          onChange={(event) =>
                            updateEventField(editingEvent.id, 'rtmpIngestUrl', event.target.value)
                          }
                        />
                      </label>
                      <label>
                        Stream Key
                        <input
                          value={editingEvent.streamKey}
                          onChange={(event) =>
                            updateEventField(editingEvent.id, 'streamKey', event.target.value)
                          }
                        />
                      </label>
                      <div className="danger-zone">
                        <button
                          className="danger"
                          type="button"
                          onClick={() => handleDeleteEvent(editingEvent.id)}
                        >
                          ลบกิจกรรมนี้
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="panel-card">
                  <h3>สร้างรหัสผ่านแบบกลุ่ม</h3>
                  <p>ระบบจะสร้างรหัสที่ไม่ซ้ำกันและสามารถใช้ได้เพียงครั้งเดียว</p>
                  <div className="form-grid">
                    <label>
                      จำนวนรหัส
                      <input
                        type="number"
                        min="1"
                        max="500"
                        value={bulkCount}
                        onChange={(event) => setBulkCount(Number(event.target.value))}
                      />
                    </label>
                    <label>
                      Prefix (ไม่บังคับ)
                      <input
                        value={bulkPrefix}
                        onChange={(event) => setBulkPrefix(event.target.value)}
                      />
                    </label>
                    <button className="primary" type="button" onClick={handleBulkGenerate}>
                      สร้างรหัสใหม่
                    </button>
                    <button className="ghost" type="button" onClick={copyUnusedCodes}>
                      คัดลอกรหัสที่ยังไม่ใช้
                    </button>
                  </div>
                </div>

                <div className="panel-card">
                  <h3>รายการรหัสผ่าน</h3>
                  <div className="select-row">
                    <input
                      placeholder="ค้นหารหัส..."
                      value={codeSearch}
                      onChange={(event) => setCodeSearch(event.target.value)}
                    />
                    <button className="ghost" type="button" onClick={() => setCodeSearch('')}>
                      ล้าง
                    </button>
                  </div>
                  <div className="code-list">
                    {filteredCodes.length === 0 ? (
                      <p className="empty">ยังไม่มีรหัสในกิจกรรมนี้</p>
                    ) : (
                      filteredCodes.slice(0, 120).map((code) => (
                        <div key={code.id} className="code-row">
                          <div>
                            <strong>{code.code}</strong>
                            <span>
                              {code.status === 'unused'
                                ? 'ยังไม่ใช้'
                                : code.status === 'used'
                                ? 'ใช้งานแล้ว'
                                : 'ปิดการใช้งาน'}
                            </span>
                          </div>
                          <div className="row-actions">
                            {code.status === 'unused' && (
                              <button
                                type="button"
                                className="ghost"
                                onClick={() => handleCodeStatus(code.id, 'disabled')}
                              >
                                ปิดใช้
                              </button>
                            )}
                            {code.status === 'disabled' && (
                              <button
                                type="button"
                                className="ghost"
                                onClick={() => handleCodeStatus(code.id, 'unused')}
                              >
                                เปิดใช้
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                  {filteredCodes.length > 120 && (
                    <p className="hint">แสดงเฉพาะ 120 รายการแรกเพื่อความเร็ว</p>
                  )}
                </div>

                <div className="panel-card">
                  <h3>ตั้งค่าผู้ดูแลระบบ</h3>
                  <p>ตั้งรหัสผู้ดูแลใหม่สำหรับการเข้าถึงหลังบ้าน</p>
                  <div className="form-grid">
                    <label>
                      Admin PIN ใหม่
                      <input
                        type="password"
                        placeholder="ตั้งค่าใหม่"
                        value={data.adminPin}
                        onChange={(event) =>
                          setData((prev) => ({ ...prev, adminPin: event.target.value }))
                        }
                      />
                    </label>
                    <button className="ghost" type="button" onClick={handleResetDemo}>
                      รีเซ็ตข้อมูลตัวอย่าง
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}
        </main>
      )}
    </div>
  )
}

export default App
