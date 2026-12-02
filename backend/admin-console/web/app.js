import { createSupportUpdates } from './updates.js'

const $ = id => document.getElementById(id)
const API = '/api/v1'
let authenticated = false, authBusy = false, logoutPending = false, epoch = 0, selection = 0, selected = null, account = null
let users = [], nextOffset = null, searchEpoch = 0, pollBusy = false, listBusy = false
let messages = [], hasOlder = false, hasNewer = false, avatarURL = '', searchTimer, cursor = 0, historyLoaded = false
let messageLoading = null, receiptCursor = null, readOperation = null
let view = 'support', viewEpoch = 0, sidebarCollapsed = false, theme = 'dark'
let managedDetailOpen = false, managedTarget = null, managedLoading = false, managedError = '', managedNavigation = 0
let managedCompact = window.innerWidth <= 900, managedListPosition = {x:0,y:0,table:0}
const drafts = new Map(), pending = new Map(), deleting = new Set()
const time = value => value ? new Date(value * 1000).toLocaleString('zh-CN', {hour12:false}) : '创建时间未记录'
const errorText = error => error.message || '连接失败，请稍后再试。'
const hint = text => { $('global-error').textContent = text; $('global-error').hidden = !text }
function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  if (className) node.className = className
  return node
}
function renderSelection() {
  $('support-section').hidden = view !== 'support'
  $('users-section').hidden = view !== 'users'
  for (const name of ['support','users']) {
    if (view === name) $(`nav-${name}`).setAttribute('aria-current','page')
    else $(`nav-${name}`).removeAttribute('aria-current')
  }
  $('chat-workspace').hidden = !selected
  $('empty-selection').hidden = Boolean(selected)
  renderManagedDetails()
  if (selected) {
    $('chat-name').textContent = selected.nickname || selected.username
    $('chat-meta').textContent = `${selected.username} · ${selected.disabled ? '账号已停用' : '人工客服会话'}`
  }
}
function collapseSidebar(collapsed) {
  sidebarCollapsed = collapsed
  $('user-sidebar').hidden = collapsed
  $('support-layout').setAttribute('data-collapsed',String(collapsed))
  $('sidebar-toggle').setAttribute('aria-expanded',String(!collapsed))
  $('sidebar-toggle').textContent = collapsed ? '展开会话列表' : '收起会话列表'
  $('list-scrim').hidden = collapsed || window.innerWidth > 700
}
function renderManagedDetails() {
  const compact = window.innerWidth <= 900
  const detailOnly = compact && view === 'users' && managedDetailOpen
  $('workspace').setAttribute('data-user-detail', String(detailOnly))
  $('manage-list-panel').hidden = detailOnly
  $('user-workspace').hidden = compact ? !detailOnly : !(selected || managedLoading || managedError)
  $('user-detail-empty').hidden = compact || Boolean(selected || managedLoading || managedError)
  $('detail-content').hidden = !selected
  $('detail-back').hidden = !detailOnly
  $('detail-loading').hidden = !managedLoading
  $('detail-error').hidden = !managedError
  $('detail-error').textContent = managedError
  $('detail-refresh').disabled = managedLoading || !(selected || managedTarget)
  if (!selected) {
    $('selected-name').textContent = managedLoading ? '正在读取资料…' : '用户资料'
    $('selected-meta').textContent = ''
  }
}
function clearManagedHistory() {
  if (!window.history.state?.wellnessAdminDetail) return
  const state = {...window.history.state}
  delete state.wellnessAdminDetail
  window.history.replaceState(state, '', window.location.pathname + window.location.search)
}
function openManagedDetails(id, {pushHistory=true}={}) {
  managedTarget = id
  if (view !== 'users' || window.innerWidth > 900) { renderSelection(); return }
  const opening = !managedDetailOpen
  if (opening) managedListPosition = {x:window.scrollX,y:window.scrollY,table:$('manage-table-scroll').scrollLeft}
  managedDetailOpen = true
  const navigation = ++managedNavigation
  if (pushHistory && window.history.state?.wellnessAdminDetail !== id) {
    const state = {...window.history.state, wellnessAdminDetail:id}
    const url = window.location.pathname + window.location.search + '#user-detail'
    if (window.history.state?.wellnessAdminDetail) window.history.replaceState(state, '', url)
    else window.history.pushState(state, '', url)
  }
  renderSelection()
  if (opening) {
    window.scrollTo(0, 0)
    window.requestAnimationFrame(() => {
      if (navigation === managedNavigation && managedDetailOpen && view === 'users') $('detail-back').focus({preventScroll:true})
    })
  }
}
function closeManagedDetails({restore=true,clearHistory=false}={}) {
  const wasOpen = managedDetailOpen
  managedDetailOpen = false
  const navigation = ++managedNavigation
  if (clearHistory) clearManagedHistory()
  renderSelection()
  if (restore && wasOpen && view === 'users') window.requestAnimationFrame(() => {
    if (navigation !== managedNavigation || managedDetailOpen || view !== 'users') return
    $('manage-table-scroll').scrollLeft = managedListPosition.table
    $('manage-list-panel').focus({preventScroll:true})
    window.scrollTo(managedListPosition.x, managedListPosition.y)
  })
}
async function setView(next, {details=false}={}) {
  if (!['support','users'].includes(next) || next === view) return
  updates.stop(); view = next; viewEpoch++; searchEpoch++; messageLoading = null
  closeManagedDetails({restore:false,clearHistory:true})
  renderSelection(); hint(''); clearHealthDetails()
  if (view === 'users' && details && selected) openManagedDetails(selected.id)
  await loadUsers()
  if (view === 'support' && selected) {
    try { await loadMessages() } catch (error) { hint(errorText(error)) }
  }
  if (view === 'users' && selected) await loadHealthDetails()
  await syncUpdates()
}
$('nav-support').addEventListener('click',() => setView('support'))
$('nav-users').addEventListener('click',() => setView('users'))
$('chat-view-user').addEventListener('click',() => setView('users', {details:true}))
$('user-contact').addEventListener('click',() => setView('support'))
$('sidebar-toggle').addEventListener('click',() => collapseSidebar(!sidebarCollapsed))
$('list-scrim').addEventListener('click',() => collapseSidebar(true))
$('empty-pick').addEventListener('click',() => collapseSidebar(false))
$('detail-back').addEventListener('click',() => {
  if (window.history.state?.wellnessAdminDetail) window.history.back()
  else closeManagedDetails()
})
window.addEventListener('popstate', event => {
  const id = event.state?.wellnessAdminDetail
  if (authenticated && view === 'users' && window.innerWidth <= 900 && id) selectUser(id, {pushHistory:false})
  else closeManagedDetails({clearHistory:!authenticated || view !== 'users'})
})
window.addEventListener('resize', () => {
  const compact = window.innerWidth <= 900
  if (compact === managedCompact) return
  managedCompact = compact
  if (compact && view === 'users' && (selected || managedLoading)) openManagedDetails(selected?.id || managedTarget)
  else closeManagedDetails({restore:false,clearHistory:true})
})
$('theme-toggle').addEventListener('click',() => {
  theme = theme === 'dark' ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme',theme)
  $('theme-toggle').textContent = theme === 'dark' ? '浅色模式' : '深色模式'
  $('theme-toggle').setAttribute('aria-label',theme === 'dark' ? '切换浅色模式' : '切换深色模式')
})
$('startup-open').addEventListener('click',() => $('startup-dialog').showModal())
$('startup-close').addEventListener('click',() => $('startup-dialog').close())
async function request(path, {method='GET', body, bearer='', blob=false, timeout=15000, onTask} = {}) {
  const started = epoch
  const headers = {'X-Wellness-Console':'1'}
  if (bearer) headers.Authorization = `Bearer ${bearer}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const controller = new AbortController()
  const deadline = setTimeout(() => controller.abort(), timeout)
  if (onTask) onTask({abort:() => controller.abort()})
  try {
    const response = await fetch(API + path, {method, headers, credentials:'same-origin', body:body === undefined ? undefined : JSON.stringify(body), cache:'no-store', signal:controller.signal})
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      const error = new Error(typeof data.detail === 'string' ? data.detail : `请求失败（${response.status}），请检查填写内容。`)
      error.status = response.status
      if (response.status === 401 && !bearer && started === epoch && authenticated) reset('登录已失效，请重新登录。')
      throw error
    }
    return response.status === 204 ? null : blob ? response.blob() : response.json()
  } finally { clearTimeout(deadline) }
}
function clearAvatar() {
  if (avatarURL) URL.revokeObjectURL(avatarURL)
  avatarURL = ''; $('avatar').hidden = true; $('avatar').removeAttribute('src'); $('avatar-placeholder').hidden = false
}
function reset(message='') {
  updates.stop(); authenticated = false; epoch++; selection++; viewEpoch++; searchEpoch++; selected = account = null
  pollBusy = listBusy = false; messageLoading = null; receiptCursor = null; readOperation = null; clearTimeout(searchTimer)
  users = []; messages = []; drafts.clear(); pending.clear(); clearAvatar(); clearHealthDetails()
  managedTarget = null; managedLoading = false; managedError = ''
  closeManagedDetails({restore:false,clearHistory:true})
  $('workspace').hidden = true; $('login-view').hidden = false
  $('password').value = ''; $('message-text').value = ''; $('users').replaceChildren(); $('messages').replaceChildren()
  $('profile-form').reset(); $('settings-form').reset(); $('audit-events').replaceChildren()
  $('manage-users').replaceChildren(); $('operator').textContent = ''
  for (const id of ['selected-name','selected-meta','chat-name','chat-meta','profile-account','created-at']) $(id).textContent = ''
  for (const id of ['settings-dialog', 'audit-dialog','startup-dialog']) if ($(id).open) $(id).close()
  renderSelection()
  $('login-error').textContent = message; hint('')
}
async function openWorkspace(owner) {
  authenticated = true; account = owner.user; epoch++; $('password').value = ''
  $('operator').textContent = account.nickname || account.username
  $('login-view').hidden = true; $('workspace').hidden = false
  $('session-retry').hidden = true; $('logout-retry').hidden = true
  view = 'support'; viewEpoch++; renderSelection(); collapseSidebar(window.innerWidth <= 700)
  await loadUsers(); await syncUpdates()
}
async function restoreSession() {
  if (authBusy || logoutPending) return
  authBusy = true; $('login-button').disabled = true; $('login-error').textContent = '正在恢复登录…'
  $('session-retry').hidden = true
  const stamp = epoch
  try {
    const owner = await request('/admin/me')
    if (stamp !== epoch) return
    $('login-error').textContent = ''; await openWorkspace(owner)
  } catch (error) {
    if (stamp !== epoch) return
    if (error.status === 401 || error.status === 403) reset(error.status === 403 ? '此账号没有管理员权限，请重新登录。' : '')
    else { $('login-error').textContent = '暂时无法恢复登录，请重试。'; $('session-retry').hidden = false }
  } finally { authBusy = false; $('login-button').disabled = false }
}
$('session-retry').addEventListener('click', restoreSession)
$('login-form').addEventListener('submit', async event => {
  event.preventDefault(); if (authBusy || logoutPending) return
  authBusy = true; $('login-button').disabled = true; $('login-error').textContent = ''; $('session-retry').hidden = true
  const stamp = ++epoch
  let provisional = ''
  let signedIn = false
  try {
    const result = await request('/auth/login', {method:'POST', bearer:'', body:{username:$('username').value.trim(), password:$('password').value}})
    provisional = result.accessToken
    await request('/admin/session', {method:'POST',bearer:provisional})
    const owner = await request('/admin/me')
    if (stamp !== epoch) return
    signedIn = true; await openWorkspace(owner)
  } catch (error) {
    if (stamp === epoch) reset(error.status === 403 ? '此账号没有管理员权限，请使用指定的账号。' : errorText(error))
  } finally {
    if (provisional && !signedIn) request('/auth/logout', {method:'POST',bearer:provisional}).catch(() => {})
    $('password').value = ''; authBusy = false; $('login-button').disabled = false
  }
})
async function signOut() {
  if (authBusy) return
  authBusy = true; logoutPending = true; reset('正在退出登录…')
  $('login-button').disabled = true; $('session-retry').hidden = true; $('logout-retry').hidden = true
  try {
    await request('/admin/session', {method:'DELETE'})
    logoutPending = false; $('login-error').textContent = ''
  } catch (error) {
    $('login-error').textContent = '退出登录未完成，请重试。'; $('logout-retry').hidden = false
  } finally { authBusy = false; $('login-button').disabled = logoutPending }
}
$('logout').addEventListener('click', signOut)
$('logout-retry').addEventListener('click', signOut)
function renderUsers() {
  const nodes = users.map(user => {
    const button = element('button', null, 'user-row')
    button.setAttribute('aria-pressed', String(selected?.id === user.id))
    const name = user.nickname || user.username
    button.append(element('span', name.slice(0,1), 'user-initial'))
    const copy = element('span', null, 'user-copy')
    copy.append(element('strong', name), element('small', `${user.disabled ? '已停用 · ' : ''}${user.username}`))
    button.append(copy)
    if (user.unreadCount) button.append(element('span', user.unreadCount > 99 ? '99+' : user.unreadCount, 'unread'))
    button.addEventListener('click', () => selectUser(user.id))
    return button
  })
  $('users').replaceChildren(...nodes)
  if (!users.length) $('users').append(element('p', '没有找到用户', 'muted'))
  $('users-more').hidden = nextOffset === null
  $('support-list-count').textContent = `已显示 ${users.length} 位用户`
  $('manage-count').textContent = `已显示 ${users.length} 位用户`
  $('manage-empty').hidden = users.length > 0
  $('manage-more').hidden = nextOffset === null
  $('manage-users').replaceChildren(...users.map(user => {
    const row = element('tr')
    row.setAttribute('aria-selected',String(selected?.id === user.id))
    const identity = element('td'), copy = element('span'), wrap = element('span',null,'table-user')
    copy.append(element('strong',user.nickname || user.username),element('small',user.username))
    wrap.append(element('span',(user.nickname || user.username).slice(0,1),'user-initial'),copy); identity.append(wrap)
    const phone = element('td',user.contactPhone || user.phoneMasked || '未填写')
    const status = element('td'), badge = element('span',user.disabled ? '已停用' : '正常','account-badge')
    badge.setAttribute('data-disabled',String(user.disabled)); status.append(badge)
    const action = element('td'), button = element('button','查看资料')
    button.setAttribute('aria-label',`查看 ${user.nickname || user.username} 的资料`)
    button.addEventListener('click',() => selectUser(user.id)); action.append(button)
    row.append(identity,phone,status,action)
    return row
  }))
}
async function loadUsers(append=false) {
  if (!authenticated) return false
  const stamp = epoch, mode = viewEpoch, searchStamp = ++searchEpoch, query = $(view === 'users' ? 'manage-search' : 'search').value.trim()
  listBusy = true
  try {
    const offset = append ? nextOffset : 0
    if (offset === null) return
    const result = await request(`/admin/users?query=${encodeURIComponent(query)}&offset=${offset}&limit=40`)
    if (stamp !== epoch || mode !== viewEpoch || searchStamp !== searchEpoch) return
    users = append ? [...users, ...result.users] : result.users
    nextOffset = result.nextOffset; renderUsers(); hint(''); return true
  } catch (error) { if (stamp === epoch) hint(errorText(error)); return false }
  finally { if (searchStamp === searchEpoch) listBusy = false }
}
$('search').addEventListener('input', () => { searchEpoch++; clearTimeout(searchTimer); searchTimer = setTimeout(() => loadUsers(), 300) })
$('users-refresh').addEventListener('click', () => loadUsers())
$('users-more').addEventListener('click', () => { if (!listBusy) loadUsers(true) })
$('manage-search').addEventListener('input', () => { searchEpoch++; clearTimeout(searchTimer); searchTimer = setTimeout(() => loadUsers(),300) })
$('manage-refresh').addEventListener('click', () => loadUsers())
$('manage-more').addEventListener('click', () => { if (!listBusy) loadUsers(true) })
function birthValue() {
  const calendar = $('calendar').value
  return calendar ? {calendar, year:Number($('birth-year').value), month:Number($('birth-month').value), day:Number($('birth-day').value), isLeapMonth:calendar === 'lunar' && $('birth-leap').checked} : null
}
function fillProfile(user) {
  selected = user
  $('selected-name').textContent = user.nickname || user.username
  $('selected-meta').textContent = `${user.username} · ${user.disabled ? '账号已停用' : '账号正常'}`
  $('profile-account').textContent = user.username; $('created-at').textContent = time(user.createdAt)
  $('nickname').value = user.nickname; $('bound-phone').value = user.phoneNumber
  $('contact-phone').value = user.contactPhone; $('note').value = user.note
  const birth = user.birthInput || {}
  $('gender').value = birth.gender || 'unspecified'; $('calendar').value = birth.calendar || ''
  for (const key of ['year','month','day']) $(`birth-${key}`).value = birth[key] || ''
  $('birth-leap').checked = Boolean(birth.isLeapMonth)
  $('birth-fields').disabled = !user.saveConsultations
  $('consent-hint').textContent = user.saveConsultations ? '修改会同步到用户的个人中心。' : '用户未开启资料保存，性别和出生信息不可修改。'
  $('account-state').textContent = user.disabled ? '已停用' : '账号正常'
  $('account-toggle').textContent = '删除账号'
  $('account-toggle').disabled = user.id === account.id || deleting.has(user.id)
  $('profile-status').textContent = ''; updateCalendar()
  renderSelection()
}
function updateCalendar() {
  const calendar = $('calendar').value
  for (const key of ['year','month','day']) $(`birth-${key}`).disabled = !calendar
  $('birth-leap').disabled = calendar !== 'lunar'
}
$('calendar').addEventListener('change', updateCalendar)
async function selectUser(id, {refresh=false,pushHistory=true}={}) {
  if (selected?.id === id && !refresh) {
    if (view === 'users') openManagedDetails(id, {pushHistory})
    else renderSelection()
    return
  }
  if (selected && selected.id !== id && profileDirty() && !confirm('当前资料尚未保存。放弃修改并切换用户吗？')) return
  if (selected) drafts.set(selected.id, $('message-text').value)
  const stamp = epoch, current = ++selection
  clearHealthDetails()
  selected = null; messages = []; hasOlder = hasNewer = false; cursor = 0; historyLoaded = false; receiptCursor = null; readOperation = null; clearAvatar()
  managedTarget = id; managedLoading = view === 'users'; managedError = ''
  if (view === 'users') openManagedDetails(id, {pushHistory})
  renderSelection()
  $('message-text').value = ''; $('send-status').textContent = ''; $('messages').replaceChildren()
  try {
    const user = await request(`/admin/users/${encodeURIComponent(id)}`)
    if (stamp !== epoch || current !== selection) return
    managedLoading = false
    fillProfile(user); $('message-text').value = drafts.get(id) || pending.get(id)?.text || ''
    $('send-status').textContent = pending.has(id) ? '上次发送未确认；再次发送相同内容会安全重试。' : '消息将保存在双方的客服会话中'
    renderSelection(); $('profile-panel').open = true
    renderUsers()
    if (view === 'support') { if (window.innerWidth <= 700) collapseSidebar(true); await loadMessages({stamp,current,id}) }
    if (view === 'users') await loadHealthDetails()
    if (user.hasAvatar) {
      const blob = await request(`/admin/users/${id}/avatar`, {blob:true})
      if (stamp !== epoch || current !== selection) return
      avatarURL = URL.createObjectURL(blob); $('avatar').src = avatarURL
      $('avatar').hidden = false; $('avatar-placeholder').hidden = true
    }
  } catch (error) {
    if (stamp === epoch && current === selection) {
      if (view === 'users' && !selected) managedError = errorText(error)
      else hint(errorText(error))
    }
  } finally {
    if (stamp === epoch && current === selection) { managedLoading = false; renderSelection() }
  }
}
function profileDirty() {
  if (!selected) return false
  if (['nickname','note'].some(key => $(key).value !== selected[key]) || $('contact-phone').value !== selected.contactPhone) return true
  if (!selected.saveConsultations) return false
  const old = selected.birthInput || {}
  const original = old.calendar ? {calendar:old.calendar,year:old.year,month:old.month,day:old.day,isLeapMonth:old.isLeapMonth} : null
  return $('gender').value !== (old.gender || 'unspecified') || JSON.stringify(birthValue()) !== JSON.stringify(original)
}
$('detail-refresh').addEventListener('click', () => {
  const id = selected?.id || managedTarget
  if (!id || managedLoading || selected && profileDirty() && !confirm('重新加载会放弃尚未保存的资料修改。继续吗？')) return
  return selectUser(id, {refresh:true,pushHistory:false})
})
$('profile-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!selected) return
  const stamp = epoch, current = selection, user = selected, changes = {profileVersion:user.profileVersion}
  const values = {nickname:$('nickname').value,contactPhone:$('contact-phone').value,note:$('note').value}
  for (const [key,value] of Object.entries(values)) if (value !== user[key]) changes[key] = value
  if (user.saveConsultations) {
    const old = user.birthInput || {}, birth = birthValue()
    if ($('gender').value !== (old.gender || 'unspecified')) changes.gender = $('gender').value
    const original = old.calendar ? {calendar:old.calendar,year:old.year,month:old.month,day:old.day,isLeapMonth:old.isLeapMonth} : null
    if (JSON.stringify(birth) !== JSON.stringify(original)) changes.birthDate = birth
  }
  if (Object.keys(changes).length === 1) { $('profile-status').textContent = '没有需要保存的修改。'; return }
  $('profile-save').disabled = true
  try {
    const result = await request(`/admin/users/${user.id}`, {method:'PATCH',body:changes})
    if (stamp !== epoch || current !== selection) return
    fillProfile(result); $('profile-status').textContent = '资料已保存。'; loadUsers(); if (view === 'users') await loadHealthDetails()
  } catch (error) { if (stamp === epoch && current === selection) $('profile-status').textContent = errorText(error) }
  finally { $('profile-save').disabled = false }
})
function clearHealthDetails() {
  $('yunqi-content').replaceChildren(); $('yunqi-content').textContent = '选择用户后读取。'
  $('health-summary').textContent = ''; $('health-updated').textContent = ''; $('health-state').textContent = ''
}
function renderYunqi(birth) {
  const target = $('yunqi-content'); target.replaceChildren(); target.textContent = ''
  if (!birth?.yunqi) { target.textContent = '尚未保存完整生日，暂无五运六气资料。'; return }
  target.append(element('p',`公历生日：${birth.solarDate} · 农历生日：${birth.lunarDate}`))
  if (birth.yunqi.boundaryDay) target.append(element('p','生日在交节日，出生时刻未定，保留交节前后两种运气背景。','field-hint'))
  for (const [index,item] of birth.yunqi.candidates.entries()) {
    const card = element('div',null,'yunqi-entry')
    const title = `${birth.yunqi.boundaryDay ? (index === 0 ? '交节前 · ' : '交节后 · ') : ''}${item.year} · ${item.ganzhi} 运气年`
    card.append(element('strong',title),element('p',`岁运：${item.annualMovement}${item.movementStrength}`),element('p',`司天：${item.governingQi} · 在泉：${item.earthQi}`),element('p',`${item.phase} · ${item.startDate} 至 ${item.endDate}`),element('p',`主气：${item.mainQi} · 客气：${item.guestQi}`))
    target.append(card)
  }
  target.append(element('p','按大寒交运、北京时间计算。传统理论背景，不等于个人体质或疾病结论。','field-hint'))
}
let healthRead = 0
async function loadHealthDetails() {
  if (!authenticated || !selected || view !== 'users') return
  const stamp = epoch, current = selection, mode = viewEpoch, id = selected.id, attempt = ++healthRead
  const valid = () => stamp === epoch && current === selection && mode === viewEpoch && attempt === healthRead && view === 'users' && selected?.id === id
  clearHealthDetails(); $('health-state').textContent = '正在读取已保存资料…'; $('yunqi-content').textContent = '正在读取五运六气…'
  try {
    const data = await request(`/admin/users/${id}/health-profile`)
    if (!valid()) return
    renderYunqi(data.birthProfile)
    if (data.saveConsultations === false) {
      $('health-state').textContent = '该用户已关闭资料保存，暂无可展示的健康画像。'; return
    }
    const memory = data.healthMemory || {}, update = data.profileUpdate
    $('health-summary').textContent = memory.notes || '尚未生成健康画像。'
    $('health-updated').textContent = memory.updatedAt ? `最近更新：${time(memory.updatedAt/1000)}` : ''
    $('health-state').textContent = update?.state === 'queued' || update?.state === 'running' ? '用户画像正在整理，当前展示已保存版本。' : update?.state === 'failed' ? '上次更新未成功，当前展示已保存版本。' : '已读取已保存的健康画像。'
  } catch (error) { if (valid()) { $('health-state').textContent = `读取失败：${errorText(error)}`; $('yunqi-content').textContent = '暂未读取到五运六气，请点击刷新重试。' } }
}
$('health-refresh').addEventListener('click',loadHealthDetails)
function clearDeletedUser(id) {
  drafts.delete(id); pending.delete(id)
  users = users.filter(user => user.id !== id)
  if (selected?.id === id) {
    selection++; selected = null; messages = []; hasOlder = hasNewer = historyLoaded = false; cursor = 0; receiptCursor = null; readOperation = messageLoading = null
    clearAvatar(); clearHealthDetails(); $('profile-form').reset(); $('message-text').value = ''; $('messages').replaceChildren()
    managedTarget = null; managedLoading = false; managedError = ''
    closeManagedDetails({clearHistory:true})
  }
  renderUsers()
}
$('account-toggle').addEventListener('click', async () => {
  if (!selected || selected.id === account?.id || deleting.has(selected.id) || $('account-toggle').disabled) return
  const user = selected
  if (!confirm(`永久删除账号「${user.nickname || user.username}」（${user.username}）？\n将清除登录账号、出生与健康资料、问诊记录和客服聊天，无法恢复。`)) return
  const stamp = epoch
  deleting.add(user.id); $('account-toggle').disabled = true
  try {
    const result = await request(`/admin/users/${user.id}`, {method:'DELETE',body:{profileVersion:user.profileVersion,confirmUsername:user.username}})
    if (stamp !== epoch) return
    if (result?.deleted !== true || result.userId !== user.id) throw Error('尚未确认删除成功，请刷新核对。')
    clearDeletedUser(user.id); hint('账号及关联资料已删除。'); await loadUsers()
  } catch (error) { if (stamp === epoch) hint(errorText(error)) }
  finally { deleting.delete(user.id); if (stamp === epoch && selected) $('account-toggle').disabled = selected.id === account?.id || deleting.has(selected.id) }
})
function renderMessages() {
  const container = $('messages'), nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100
  const nodes = messages.map(message => {
    const row = element('div', null, `message ${message.sender}`)
    row.append(element('span', `${message.sender === 'support' ? '你 · 客服' : '用户'} · ${time(message.createdAt)}`, 'message-meta'), element('div', message.text, 'bubble'))
    if (message.sender === 'support' && message.readAt !== undefined) row.append(element('span', message.sender === 'support' ? (message.readAt === null ? '用户未读' : '用户已读') : (message.readAt === null ? '未读' : '已读'), 'message-meta receipt'))
    return row
  })
  container.replaceChildren(...nodes)
  if (!messages.length) container.append(element('p', '还没有消息。\n你可以向这位用户发送第一条问候。', 'chat-empty'))
  if (nearBottom) container.scrollTop = container.scrollHeight
  $('messages-more').hidden = !hasOlder
}
function retainReceipt(previous,item) {
  return Number.isFinite(previous?.readAt) && !Number.isFinite(item.readAt) ? {...item,readAt:previous.readAt,userVisibleUntil:previous.userVisibleUntil} : item
}
function mergeReceipts(updates) {
  let changed = false
  for (const update of updates || []) {
    const item = messages.find(message => message.sequence === update.sequence)
    if (item && Number.isFinite(update.readAt) && item.readAt !== update.readAt) {
      Object.assign(item,{readAt:update.readAt,userVisibleUntil:update.userVisibleUntil}); changed = true
    }
  }
  return changed
}
async function markVisibleMessages() {
  if (!authenticated || !selected || document.hidden || view !== 'support' || receiptCursor === null) return
  const stamp = epoch, current = selection, mode = viewEpoch, id = selected.id
  if (readOperation?.stamp === stamp && readOperation?.current === current) return
  const operation = {stamp,current}; readOperation = operation
  const valid = () => stamp === epoch && current === selection && mode === viewEpoch && !document.hidden && view === 'support'
  try {
    while (valid()) {
      const container = $('messages'), bounds = container.getBoundingClientRect?.()
      if (!bounds || bounds.bottom <= bounds.top || container.clientHeight <= 0) break
      const sequences = messages.filter((message,index) => {
        const row = container.children[index], rect = row?.getBoundingClientRect?.()
        return message.sender === 'user' && message.readAt === null && rect && rect.bottom > bounds.top && rect.top < bounds.bottom
      }).slice(0,50).map(message => message.sequence)
      if (!sequences.length) break
      const result = await request(`/admin/users/${id}/support/read`,{method:'POST',body:{sequences}})
      if (!valid()) return
      const changed = mergeReceipts(result.receiptUpdates)
      if (Number.isSafeInteger(result.unreadCount)) {
        users = users.map(user => user.id === id ? {...user,unreadCount:result.unreadCount} : user); renderUsers()
      }
      if (!changed) break
      renderMessages()
    }
  } catch (error) { if (valid()) hint(errorText(error)) }
  finally { if (readOperation === operation) readOperation = null }
}
$('messages').addEventListener('scroll',markVisibleMessages)
async function loadMessages({stamp=epoch,current=selection,id=selected?.id,older=false}={}) {
  if (!id || stamp !== epoch || current !== selection || document.hidden || view !== 'support') return false
  const mode = viewEpoch
  if (messageLoading?.stamp === stamp && messageLoading?.current === current) { await messageLoading.done; return loadMessages({stamp,current,id,older}) }
  let finish
  const operation = {stamp,current,done:new Promise(resolve => {finish=resolve})}; messageLoading = operation
  try {
  let query = older && messages.length ? `?before=${messages[0].sequence}` : historyLoaded ? `?after=${cursor}` : ''
  if (receiptCursor !== null) query += `${query ? '&' : '?'}receiptsAfter=${receiptCursor}`
  const result = await request(`/admin/users/${id}/support/messages${query}`)
  if (stamp !== epoch || current !== selection || mode !== viewEpoch || view !== 'support') return
  if (!older && result.hasNewer && (!result.messages.length || result.messages.at(-1).sequence <= cursor)) throw Error('消息同步进度异常，请重试。')
  if (result.hasMoreReceipts && (!Number.isSafeInteger(result.receiptCursor) || result.receiptCursor <= (receiptCursor || 0))) throw Error('已读状态同步进度异常。')
  let changed = !historyLoaded || result.messages.some(item => !messages.some(previous => previous.sequence === item.sequence))
  const merged = new Map(messages.map(item => [item.sequence,item]))
  result.messages.forEach(item => merged.set(item.sequence,retainReceipt(merged.get(item.sequence),item)))
  messages = [...merged.values()].sort((a,b) => a.sequence-b.sequence)
  changed = mergeReceipts(result.receiptUpdates) || changed
  if (Number.isSafeInteger(result.receiptCursor)) receiptCursor = result.receiptCursor
  if (older || !historyLoaded) hasOlder = result.hasOlder
  if (!older) {
    historyLoaded = true; hasNewer = Boolean(result.hasNewer || result.hasMoreReceipts)
    if (result.messages.length) cursor = Math.max(cursor, result.messages.at(-1).sequence)
  }
  const previousHeight = $('messages').scrollHeight, previousTop = $('messages').scrollTop
  if (changed) renderMessages()
  $('connection-state').textContent = '已连接'
  if (older) $('messages').scrollTop = $('messages').scrollHeight - previousHeight + previousTop
  const sequence = cursor
  const atEnd = $('messages').scrollHeight - $('messages').scrollTop - $('messages').clientHeight < 100
  if (receiptCursor === null && sequence && !document.hidden && atEnd && view === 'support' && mode === viewEpoch) {
    const read = await request(`/admin/users/${id}/support/read`, {method:'POST',body:{sequence}})
    if (stamp === epoch && current === selection && mode === viewEpoch && Number.isSafeInteger(read?.unreadCount)) {
      users = users.map(user => user.id === id ? {...user,unreadCount:read.unreadCount} : user)
      renderUsers()
    }
  }
  if (receiptCursor !== null) await markVisibleMessages()
  return true
  } catch (error) {
    if (error.status === 404 && stamp === epoch && current === selection && selected?.id === id) { clearDeletedUser(id); return true }
    throw error
  } finally { if (messageLoading === operation) messageLoading = null; finish() }
}
$('messages-more').addEventListener('click', async () => {
  if (pollBusy || !selected) return
  pollBusy = true
  try { await loadMessages({older:true}) } catch (error) { hint(errorText(error)) }
  finally { pollBusy = false }
})
$('message-text').addEventListener('input', () => { if (selected) drafts.set(selected.id,$('message-text').value) })
$('message-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!selected || $('message-send').disabled || view !== 'support') return
  const id = selected.id, text = $('message-text').value.trim()
  if (!text) return
  let item = pending.get(id)
  if (!item || item.text !== text) { item = {clientMessageId:crypto.randomUUID(),text}; pending.set(id,item) }
  const stamp = epoch, current = selection
  $('message-send').disabled = true; $('send-status').textContent = '发送中…'
  try {
    const result = await request(`/admin/users/${id}/support/messages`, {method:'POST',body:item})
    if (stamp !== epoch) return
    if (pending.get(id) === item) pending.delete(id)
    if ((drafts.get(id) || '').trim() === text) drafts.delete(id)
    if (current !== selection) return
    if ($('message-text').value.trim() === text) $('message-text').value = ''
    const merged = new Map(messages.map(message => [message.sequence,message])); merged.set(result.sequence,retainReceipt(merged.get(result.sequence),result))
    messages = [...merged.values()].sort((a,b) => a.sequence-b.sequence)
    renderMessages(); $('messages').scrollTop = $('messages').scrollHeight; $('send-status').textContent = '已发送'
  } catch (error) { if (stamp === epoch && current === selection) $('send-status').textContent = `${errorText(error)} 再次发送相同内容可重试。` }
  finally { $('message-send').disabled = false }
})
let realtimeError = ''
const updates = createSupportUpdates({
  request:(query,options) => request('/admin/support/changes'+query,options),
  active:() => authenticated && !document.hidden && view === 'support',
  changed:async () => {
    if (!await loadUsers()) throw Error('无法更新会话列表。')
    if (selected) {
      do { if (!await loadMessages()) throw Error('正在同步会话。') } while (hasNewer && authenticated && selected && view === 'support')
    }
    $('connection-state').textContent = '已连接'
  },
  failed:error => { if (authenticated) { realtimeError = errorText(error); $('connection-state').textContent = '连接中断，正在重连'; hint(realtimeError) } },
  connected:() => { if (authenticated) { $('connection-state').textContent = '已连接'; if (realtimeError && $('global-error').textContent === realtimeError) hint(''); realtimeError = '' } },
  schedule:setTimeout, cancel:clearTimeout
})
async function syncUpdates() {
  if (!authenticated || document.hidden || view !== 'support') { updates.stop(); return }
  await updates.start()
}
document.addEventListener('visibilitychange',syncUpdates)
$('settings-open').addEventListener('click', async () => {
  const stamp = epoch
  try {
    const result = await request('/admin/settings'); if (stamp !== epoch) return
    $('support-name').value = result.name; $('support-phone').value = result.phoneNumber
    $('settings-status').textContent = ''; $('settings-dialog').showModal()
  } catch (error) { if (stamp === epoch) hint(errorText(error)) }
})
$('settings-close').addEventListener('click', () => $('settings-dialog').close())
$('settings-form').addEventListener('submit', async event => {
  event.preventDefault(); const stamp = epoch; $('settings-save').disabled = true
  try {
    await request('/admin/settings', {method:'PUT',body:{name:$('support-name').value,phoneNumber:$('support-phone').value}})
    if (stamp === epoch) $('settings-status').textContent = '已保存，客户端下次打开页面即会获取。'
  } catch (error) { if (stamp === epoch) $('settings-status').textContent = errorText(error) }
  finally { $('settings-save').disabled = false }
})
const actions = {delete_account:'删除账号',view_health_profile:'查看健康资料',profile_update:'修改资料',disable_account:'停用账号',enable_account:'恢复账号',support_reply:'发送客服消息',support_settings:'更新客服设置'}
$('audit-open').addEventListener('click', async () => {
  const stamp = epoch
  try {
    const result = await request('/admin/audit'); if (stamp !== epoch) return
    $('audit-events').replaceChildren(...result.events.map(item => element('div',`${time(item.createdAt)} · ${actions[item.action] || item.action}\n${item.targetId || '客服设置'} · ${item.fields.join('、')}`, 'audit-event')))
    if (!result.events.length) $('audit-events').append(element('p','暂无操作记录','muted'))
    $('audit-dialog').showModal()
  } catch (error) { if (stamp === epoch) hint(errorText(error)) }
})
$('audit-close').addEventListener('click', () => $('audit-dialog').close())
window.addEventListener('pageshow', event => {
  if (event.persisted) { reset(); restoreSession() }
})
const sessionReady = restoreSession()
