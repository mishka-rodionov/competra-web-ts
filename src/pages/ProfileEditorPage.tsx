import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { uploadRepository } from '../api/uploadRepository'
import { userRepository } from '../api/userRepository'
import { AvatarPlaceholder } from '../components/AvatarPlaceholder'
import { BackButton } from '../components/BackButton'
import { ErrorMessage } from '../components/ErrorMessage'
import { FullscreenImageViewer } from '../components/FullscreenImageViewer'
import { GenderSelector } from '../components/GenderSelector'
import { Loading } from '../components/Loading'
import { TextInput } from '../components/TextInput'
import { UnsavedChangesDialog } from '../components/UnsavedChangesDialog'
import { AvatarCropDialog } from '../features/profile/AvatarCropDialog'
import { HeartRateZonesList } from '../features/diary/HeartRateViews'
import { useLeaveGuard } from '../lib/useLeaveGuard'
import { MAX_PROFILE_BPM, MIN_PROFILE_BPM, heartRateZones, validateProfileHeartRate } from '../lib/heartRate'
import { useUserProfile } from '../features/profile/hooks'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents } from '../lib/analytics/events'
import type { Gender } from '../types/user'

export function ProfileEditorPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data: profile, isLoading } = useUserProfile()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [loadedProfileId, setLoadedProfileId] = useState<string | null>(null)
  const [lastName, setLastName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [middleName, setMiddleName] = useState('')
  const [birthDateStr, setBirthDateStr] = useState('')
  const [gender, setGender] = useState<Gender | null>(null)
  const [maxHeartRateStr, setMaxHeartRateStr] = useState('')
  const [restingHeartRateStr, setRestingHeartRateStr] = useState('')
  const [heartRateError, setHeartRateError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [pendingAvatarSrc, setPendingAvatarSrc] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [showAvatarViewer, setShowAvatarViewer] = useState(false)

  // Что было в полях при загрузке: фото сохраняется сразу и в сравнении не участвует.
  const [loadedFields, setLoadedFields] = useState<string | null>(null)
  const fields = JSON.stringify([lastName, firstName, middleName, birthDateStr, gender, maxHeartRateStr, restingHeartRateStr])
  const guard = useLeaveGuard(loadedFields != null && fields !== loadedFields)

  if (profile && profile.id !== loadedProfileId) {
    const birthDate = profile.birthDate != null ? new Date(profile.birthDate).toISOString().slice(0, 10) : ''
    const maxBpm = profile.maxHeartRate != null ? String(profile.maxHeartRate) : ''
    const restingBpm = profile.restingHeartRate != null ? String(profile.restingHeartRate) : ''
    setLoadedProfileId(profile.id)
    setLastName(profile.lastName)
    setFirstName(profile.firstName)
    setMiddleName(profile.middleName ?? '')
    setBirthDateStr(birthDate)
    setGender(profile.gender)
    setMaxHeartRateStr(maxBpm)
    setRestingHeartRateStr(restingBpm)
    setLoadedFields(
      JSON.stringify([profile.lastName, profile.firstName, profile.middleName ?? '', birthDate, profile.gender, maxBpm, restingBpm]),
    )
  }

  const maxHeartRate = maxHeartRateStr.trim() ? parseInt(maxHeartRateStr, 10) : null
  const restingHeartRate = restingHeartRateStr.trim() ? parseInt(restingHeartRateStr, 10) : null
  const birthDateMs = birthDateStr ? new Date(birthDateStr).getTime() : null
  // Предпросмотр зон: значения вне 30–250 не учитываются, без ЧСС макс — оценка по возрасту.
  const previewZones = useMemo(() => {
    const valid = (v: number | null) => (v != null && v >= MIN_PROFILE_BPM && v <= MAX_PROFILE_BPM ? v : null)
    return heartRateZones(valid(maxHeartRate), valid(restingHeartRate), birthDateMs)
  }, [maxHeartRate, restingHeartRate, birthDateMs])

  function handleAvatarFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setAvatarError(null)
    const reader = new FileReader()
    reader.onload = () => setPendingAvatarSrc(reader.result as string)
    reader.readAsDataURL(file)
  }

  async function handleAvatarCropped(blob: Blob) {
    setAvatarError(null)
    setAvatarUploading(true)
    const uploadResult = await uploadRepository.uploadFile(blob, 'avatar.jpg', 'avatar')
    if (uploadResult.kind === 'error') {
      setAvatarError(uploadResult.message)
      setAvatarUploading(false)
      return
    }
    const patchResult = await userRepository.updateProfile({ avatar_url: uploadResult.data })
    if (patchResult.kind === 'success') {
      await queryClient.invalidateQueries({ queryKey: ['user-profile'] })
      setPendingAvatarSrc(null)
    } else {
      setAvatarError(patchResult.message)
    }
    setAvatarUploading(false)
  }

  /** true — сохранено. Куда уйти дальше, решает вызывающий. */
  async function save(): Promise<boolean> {
    if (!lastName.trim() || !firstName.trim()) {
      setError('Укажите фамилию и имя')
      return false
    }
    setError(null)
    const hrError = validateProfileHeartRate(maxHeartRate, restingHeartRate)
    setHeartRateError(hrError)
    if (hrError) return false
    const heartRateChanged = maxHeartRate !== (profile?.maxHeartRate ?? null) || restingHeartRate !== (profile?.restingHeartRate ?? null)
    setSaving(true)
    const result = await userRepository.updateProfile({
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      middle_name: middleName.trim() || null,
      birth_date: birthDateStr ? new Date(birthDateStr).getTime() : null,
      ...(gender != null && { gender }),
      update_heart_rate: true,
      max_heart_rate: maxHeartRate,
      resting_heart_rate: restingHeartRate,
    })
    if (result.kind === 'success') {
      analytics.trackEvent(AnalyticsEvents.profileEditSaved)
      if (heartRateChanged) {
        analytics.trackEvent(
          AnalyticsEvents.profileHeartRateSaved(result.data.maxHeartRate != null, result.data.restingHeartRate != null),
        )
      }
      await queryClient.invalidateQueries({ queryKey: ['user-profile'] })
      return true
    }
    setError(result.message)
    setSaving(false)
    return false
  }

  async function handleSave() {
    if (!(await save())) return
    guard.allowLeave()
    navigate('/profile')
  }

  async function handleSaveAndLeave() {
    const saved = await save()
    if (saved) guard.leave()
    return saved
  }

  const canSave = !saving && lastName.trim() !== '' && firstName.trim() !== ''

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-1 border-b border-outline-variant px-1 py-1">
        <BackButton onClick={() => navigate(-1)} />
        <h1 className="text-lg font-medium">Редактирование профиля</h1>
      </header>

      {isLoading ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-4 p-4">
          <div className="flex justify-center">
            <div className="relative h-24 w-24">
              <button
                type="button"
                onClick={() => profile?.avatarUrl && setShowAvatarViewer(true)}
                className="h-24 w-24 overflow-hidden rounded-full bg-surface-variant"
                aria-label="Просмотреть аватар"
              >
                {profile?.avatarUrl ? (
                  <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <AvatarPlaceholder firstName={firstName} lastName={lastName} textClassName="text-3xl" />
                )}
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Изменить аватар"
                className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-on-primary"
              >
                ✎
              </button>
              <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarFileSelected} />
            </div>
          </div>

          <TextInput label="Фамилия" value={lastName} onChange={setLastName} />
          <TextInput label="Имя" value={firstName} onChange={setFirstName} />
          <TextInput label="Отчество" value={middleName} onChange={setMiddleName} />
          <label className="flex flex-col gap-1">
            <span className="text-sm text-on-surface-variant">Дата рождения</span>
            <input
              type="date"
              value={birthDateStr}
              onChange={(e) => setBirthDateStr(e.target.value)}
              className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
            />
          </label>
          <GenderSelector value={gender} onChange={setGender} />

          <div className="flex flex-col gap-2">
            <h2 className="text-base font-medium text-fg">Пульсовые зоны</h2>
            <div className="flex gap-2">
              <HeartRateInput label="ЧСС макс" value={maxHeartRateStr} onChange={(v) => { setMaxHeartRateStr(v); setHeartRateError(null) }} />
              <HeartRateInput label="ЧСС покоя" value={restingHeartRateStr} onChange={(v) => { setRestingHeartRateStr(v); setHeartRateError(null) }} />
            </div>
            {heartRateError && <ErrorMessage message={heartRateError} />}
            {previewZones ? (
              <>
                <p className="text-sm text-on-surface-variant">
                  {previewZones.isMaxEstimated ? `Оценка по возрасту: ${previewZones.maxHeartRate}. ` : ''}
                  Зоны {previewZones.restingHeartRate != null ? 'по резерву пульса (Карвонен)' : 'в процентах от ЧСС макс'}.
                </p>
                <HeartRateZonesList zones={previewZones} />
              </>
            ) : (
              <p className="text-sm text-on-surface-variant">
                Укажите ЧСС макс или дату рождения — по ним считаются зоны пульса в тренировках.
              </p>
            )}
          </div>

          {error && <ErrorMessage message={error} />}

          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="rounded-md bg-primary px-4 py-3 text-sm font-medium text-on-primary disabled:opacity-50"
          >
            {saving ? 'Сохранение…' : 'Сохранить'}
          </button>
        </div>
      )}

      {guard.isBlocked && (
        <UnsavedChangesDialog
          onSaveAndLeave={handleSaveAndLeave}
          onLeave={guard.leave}
          onStay={guard.stay}
          error={heartRateError ?? error}
        />
      )}
      {pendingAvatarSrc && (
        <AvatarCropDialog
          imageSrc={pendingAvatarSrc}
          uploading={avatarUploading}
          error={avatarError}
          onConfirm={handleAvatarCropped}
          onCancel={() => setPendingAvatarSrc(null)}
        />
      )}
      {showAvatarViewer && profile?.avatarUrl && (
        <FullscreenImageViewer url={profile.avatarUrl} onClose={() => setShowAvatarViewer(false)} />
      )}
    </div>
  )
}

function HeartRateInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-1 flex-col gap-1">
      <span className="text-sm text-on-surface-variant">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        value={value}
        placeholder="уд/мин"
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 3))}
        className="rounded-md border border-outline bg-surface px-3 py-2 text-fg"
      />
    </label>
  )
}
