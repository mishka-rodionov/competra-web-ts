import { useQueryClient } from '@tanstack/react-query'
import { runRepository } from '../api/runRepository'
import { BackButton } from '../components/BackButton'
import { labyrinthRequestFields } from '../features/management/labyrinthRequest'
import { defaultLabyrinthRuns } from '../lib/runTotals'
import { DISCIPLINE_LABYRINTH, LABYRINTH_DEFAULT_RUNS } from '../types/runs'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { clubRepository } from '../api/clubRepository'
import { competitionRepository } from '../api/competitionRepository'
import { distanceRepository } from '../api/distanceRepository'
import { groupRepository } from '../api/groupRepository'
import { ErrorMessage } from '../components/ErrorMessage'
import { Loading } from '../components/Loading'
import { UnsavedChangesDialog } from '../components/UnsavedChangesDialog'
import { DistanceDialog } from '../features/management/DistanceDialog'
import { GroupDialog } from '../features/management/GroupDialog'
import { StandardGroupsDialog } from '../features/management/StandardGroupsDialog'
import {
  BasicStep,
  DistancesStep,
  GroupsStep,
  OrganizerStep,
  RegistrationStep,
} from '../features/management/CreateCompetitionSteps'
import {
  competitionStartMillis,
  isOrganizerStepValid,
  isRegistrationStartAfterCompetition,
} from '../features/management/createCompetitionValidation'
import { parseXmlCoursePreviews, xmlCourseKey } from '../features/management/types'
import { competitionFormat } from '../lib/byChoiceMode'
import {
  competitionCourseFormat,
  effectiveFormat,
  formatRanksByScore,
  groupsWithoutRequiredControlTime,
  INHERIT_FORMAT,
  isMixedFormat,
} from '../lib/courseFormat'
import { LABYRINTH_GROUP_TITLES, matchDistanceKey, parseGroupTitle, STANDARD_GROUP_TITLES } from '../lib/standardGroups'
import { teamScoringAnalyticsValue, teamScoringRequest } from '../lib/teamScoring'
import type { CreateCompetitionFormState, PendingDistance, PendingGroup, XmlCoursePreview } from '../features/management/types'
import { useUserProfile } from '../features/profile/hooks'
import { analytics } from '../lib/analytics/analytics'
import { AnalyticsEvents, type CreateCompetitionStep } from '../lib/analytics/events'
import { DEFAULT_TIME_ZONE, zonedDateTimeToUtcMillis } from '../lib/dateUtils'
import { isDebugEnvironment } from '../lib/debugEnv'
import { useLeaveGuard } from '../lib/useLeaveGuard'
import type { Club } from '../types/club'
import type { CreateGroupRequest } from '../types/group'
import type { Distance, SaveDistanceRequest } from '../types/distance'

const DAY_MS = 24 * 60 * 60 * 1000

const INITIAL_FORM: CreateCompetitionFormState = {
  title: '',
  startDateStr: '',
  startTime: '10:00',
  zoneId: DEFAULT_TIME_ZONE,
  address: '',
  latitude: null,
  longitude: null,
  description: '',
  direction: 'FORWARD',
  byChoiceMode: 'SCORE',
  teamScoring: null,
  isFinishRegistration: false,
  discipline: 'CLASSIC',
  chipReuse: false,
  mispunchPolicy: 'DISQUALIFY',
  mispunchPenaltySeconds: '',
  punchingSystem: 'SPORTIDUINO',
  startTimeMode: 'USER_SET',
  startInterval: 60,
  controlTimeMinutes: '',
  timeOvertimePolicy: 'IGNORE',
  scoreOvertimePolicy: 'SCORE_PENALTY',
  registrationOpenImmediately: true,
  regStartDateStr: '',
  regStartTime: '10:00',
  registrationEndMode: 'AT_COMPETITION_START',
  maxParticipants: '',
  feeAmount: '',
  feeCurrency: 'RUB',
  imageUrl: null,
  organizingClubId: null,
  organizerName: '',
  contactPhone: '',
  contactEmail: '',
  website: '',
  regulationUrl: '',
  mapUrl: '',
  isTest: false,
}

const STEP_TITLES = ['Основное', 'Регистрация', 'Организатор', 'Дистанции', 'Группы']

const STEP_NAMES: CreateCompetitionStep[] = ['common', 'registration', 'organizator', 'distance', 'groups']
const KIND_OF_SPORT = 'Orienteering'

/** Открытый диалог дистанции или группы: index — правка элемента списка, null — новый. */
interface EditTarget {
  index: number | null
}

/**
 * Что уже сохранено на сервере при прошлых попытках «Завершить». Соревнование сохраняется upsert'ом
 * по тому же competitionId, а дистанции — с их серверными id, поэтому повтор после ошибки ничего не дублирует.
 */
interface PublishProgress {
  /** Ключ дистанции мастера → её id на сервере. */
  savedDistanceIds: Map<string, number>
  /** Импортированный XML: содержимое файла и созданные из него дистанции. */
  imported: { content: string; distances: Distance[] } | null
}

export function CreateCompetitionPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const isPastEvent = searchParams.get('past') === '1'
  const { data: profile } = useUserProfile()

  // Один id на весь мастер: повторное «Завершить» обновляет то же соревнование, а не создаёт новое.
  const [competitionId] = useState(() => crypto.randomUUID())
  const progress = useRef<PublishProgress>({ savedDistanceIds: new Map(), imported: null })

  const [step, setStep] = useState(0)
  const [form, setForm] = useState<CreateCompetitionFormState>(INITIAL_FORM)
  // Форма до правок: пустая плюс подставленное из профиля.
  const [emptyForm, setEmptyForm] = useState<CreateCompetitionFormState>(INITIAL_FORM)
  const [distances, setDistances] = useState<PendingDistance[]>([])
  const [groups, setGroups] = useState<PendingGroup[]>([])
  const [distanceDialog, setDistanceDialog] = useState<EditTarget | null>(null)
  const [groupDialog, setGroupDialog] = useState<EditTarget | null>(null)
  const [showStandardGroups, setShowStandardGroups] = useState(false)
  const [importXmlName, setImportXmlName] = useState<string | null>(null)
  const [importXmlContent, setImportXmlContent] = useState<string | null>(null)
  const [importedPreviews, setImportedPreviews] = useState<XmlCoursePreview[]>([])
  const [myClubs, setMyClubs] = useState<Club[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prefilledProfileId, setPrefilledProfileId] = useState<string | null>(null)

  // Организатор и контакты по умолчанию — из профиля; не перетираем, если поле уже заполнено.
  if (profile && profile.id !== prefilledProfileId) {
    setPrefilledProfileId(profile.id)
    const fullName = [profile.lastName, profile.firstName, profile.middleName].filter(Boolean).join(' ')
    const withProfile = (prev: CreateCompetitionFormState): CreateCompetitionFormState => ({
      ...prev,
      organizerName: prev.organizerName || fullName,
      contactPhone: prev.contactPhone || (profile.phoneNumber ?? ''),
      contactEmail: prev.contactEmail || (profile.email ?? ''),
    })
    setForm(withProfile)
    setEmptyForm(withProfile)
  }

  // Незаконченный мастер нигде не хранится: уйти с заполненного — только после вопроса.
  const guard = useLeaveGuard(
    distances.length > 0 ||
      groups.length > 0 ||
      importXmlContent != null ||
      JSON.stringify(form) !== JSON.stringify(emptyForm),
  )

  useEffect(() => {
    clubRepository.getMyClubs().then((result) => {
      if (result.kind === 'success') setMyClubs(result.data)
    })
  }, [])

  // Формат по умолчанию и форматы дистанций (импортированные из XML — как у соревнования): от них
  // зависят политики КВ, штраф очками у групп и командный зачёт.
  const defaultFormat = competitionCourseFormat(form.direction, form.byChoiceMode)
  const courseFormats = [defaultFormat, ...distances.map((d) => effectiveFormat(d, defaultFormat))]
  const hasScoreCourses = courseFormats.some(formatRanksByScore)
  const hasTimeCourses = courseFormats.some((f) => !formatRanksByScore(f))
  /** Места в группе с дистанцией [distanceKey] — по баллам? Дистанция из XML или без дистанции — как у соревнования. */
  const isScoreOForDistance = (distanceKey: string) =>
    formatRanksByScore(effectiveFormat(distances.find((d) => d.key === distanceKey), defaultFormat))

  function patchForm(patch: Partial<CreateCompetitionFormState>) {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  const distanceOptions: [string, string][] = [
    ...distances.map((d, i): [string, string] => [d.key, d.name ?? `Дистанция ${i + 1}`]),
    ...importedPreviews.map((p, i): [string, string] => [xmlCourseKey(i), p.name]),
  ]

  function groupsUsingDistance(key: string): string[] {
    return groups.filter((g) => g.distanceKey === key).map((g) => g.title)
  }

  function removeDistance(index: number) {
    const used = groupsUsingDistance(distances[index].key)
    if (used.length > 0) {
      setError(`Дистанция используется в группах ${used.join(', ')} — сначала смените им дистанцию или удалите их`)
      return
    }
    setError(null)
    setDistances(distances.filter((_, i) => i !== index))
  }

  function goBack() {
    setError(null)
    if (step > 0) setStep(step - 1)
    else navigate('/management')
  }

  // Дистанцию можно добавить до смены режима старта на «по стартовой станции» — тогда у неё не будет
  // стартового КП, и чтение чипа на финише уйдёт в DSQ. Не даём пройти шаг, пока такие дистанции есть.
  const distancesWithoutStartCp =
    form.startTimeMode === 'BY_START_STATION' ? distances.filter((d) => d.startControlPoint == null) : []

  // Группы без нужного КВ: на дистанции с баллами со штрафом без КВ штраф не начислится.
  const groupsWithoutControlTime = groupsWithoutRequiredControlTime(
    groups,
    (g) => isScoreOForDistance(g.distanceKey),
    form.scoreOvertimePolicy,
    form.controlTimeMinutes ? parseInt(form.controlTimeMinutes, 10) : null,
  )

  const nextEnabled =
    step === 0
      ? form.title.trim() !== '' && form.startDateStr !== '' && form.zoneId !== '' && (form.address.trim() !== '' || isPastEvent)
      : step === 1
        ? (form.registrationOpenImmediately || form.regStartDateStr !== '') && !isRegistrationStartAfterCompetition(form)
        : step === 2
          ? isOrganizerStepValid(form) || isPastEvent
          : step === 3
            ? distancesWithoutStartCp.length === 0
            : (groups.length > 0 || isPastEvent) && groupsWithoutControlTime.length === 0

  async function handlePickXml(file: File) {
    const content = await file.text()
    const previews = parseXmlCoursePreviews(content)
    setImportXmlName(file.name)
    setImportXmlContent(content)
    setImportedPreviews(previews)
    if (previews.length > 0) analytics.trackEvent(AnalyticsEvents.createCompetitionCoursesImported(previews.length))
  }

  function clearXml() {
    const used = groups.filter((g) => g.distanceKey.startsWith('xml:')).map((g) => g.title)
    if (used.length > 0) {
      setError(`Дистанции из файла используются в группах ${used.join(', ')} — сначала смените им дистанцию или удалите их`)
      return
    }
    setError(null)
    setImportXmlName(null)
    setImportXmlContent(null)
    setImportedPreviews([])
  }

  function addStandardGroups(titles: string[], defaultDistanceKey: string) {
    const existing = new Set(groups.map((g) => g.title.trim().toLowerCase()))
    const added = titles
      .filter((title) => !existing.has(title.toLowerCase()))
      .map((title): PendingGroup => {
        const info = parseGroupTitle(title)
        const distanceKey = matchDistanceKey(title, distanceOptions) ?? defaultDistanceKey
        const isScoreO = isScoreOForDistance(distanceKey)
        return {
          title,
          gender: info?.gender ?? null,
          minAge: info?.minAge ?? null,
          maxAge: info?.maxAge ?? null,
          maxParticipants: null,
          distanceKey,
          timeLimitMinutes: null,
          scorePenaltyPerMinute: isScoreO ? 1 : null,
          maxLatenessMinutes: isScoreO ? 30 : null,
          teamCountedResults: null,
        }
      })
    setShowStandardGroups(false)
    if (added.length === 0) return
    setGroups([...groups, ...added])
    analytics.trackEvent(AnalyticsEvents.createCompetitionStandardGroupsAdded(added.length))
  }

  function fillTestData() {
    const now = Date.now()
    setForm((prev) => ({
      ...prev,
      title: `[ТЕСТ] Соревнование ${now % 100000}`,
      startDateStr: new Date(now + 7 * DAY_MS).toISOString().slice(0, 10),
      startTime: '11:00',
      address: 'Москва, Лосиный Остров',
      description: 'Тестовое соревнование для отладки. Создано автозаполнением.',
      direction: 'FORWARD',
      punchingSystem: 'SPORTIDUINO',
      startTimeMode: 'USER_SET',
      startInterval: 60,
      registrationOpenImmediately: true,
      registrationEndMode: 'AT_COMPETITION_START',
      maxParticipants: '100',
      feeAmount: '500',
      feeCurrency: 'RUB',
      contactPhone: '+79990000000',
      contactEmail: 'test@example.com',
      website: 'https://example.com',
      isTest: true,
    }))
  }

  useEffect(() => {
    analytics.trackEvent(AnalyticsEvents.createCompetitionStarted(KIND_OF_SPORT))
  }, [])

  function goNext() {
    analytics.trackEvent(AnalyticsEvents.createCompetitionStepCompleted(STEP_NAMES[step]))
    if (step < 4) {
      setError(null)
      setStep(step + 1)
    } else {
      publish()
    }
  }

  function fail(message: string) {
    setError(message)
    setSaving(false)
  }

  async function publish() {
    const startMs = competitionStartMillis(form)
    if (startMs == null) return
    setSaving(true)
    setError(null)

    const regStart = form.registrationOpenImmediately
      ? null
      : form.regStartDateStr
        ? zonedDateTimeToUtcMillis(form.regStartDateStr, form.regStartTime, form.zoneId)
        : null
    const regEnd = form.registrationEndMode === 'DAY_BEFORE_START' ? startMs - DAY_MS : startMs

    // Upsert по стабильному competitionId: при повторе после ошибки обновляет уже созданное соревнование.
    const createResult = await competitionRepository.createCompetition({
      competitionId,
      competition: {
        title: form.title.trim(),
        startDate: startMs,
        endDate: null,
        kindOfSport: KIND_OF_SPORT,
        description: form.description.trim() || null,
        address: form.address.trim() || null,
        coordinates: form.latitude != null && form.longitude != null ? { latitude: form.latitude, longitude: form.longitude } : null,
        status: isPastEvent ? 'FINISHED' : regStart == null ? 'REGISTRATION_OPEN' : 'CREATED',
        registrationStart: regStart,
        registrationEnd: regEnd,
        maxParticipants: form.maxParticipants ? parseInt(form.maxParticipants, 10) : null,
        feeAmount: form.feeAmount ? parseFloat(form.feeAmount) : null,
        feeCurrency: form.feeAmount ? form.feeCurrency : null,
        mainOrganizerId: profile?.id ?? null,
        organizerName: form.organizerName.trim() || null,
        contactEmail: form.contactEmail.trim() || null,
        contactPhone: form.contactPhone.trim() || null,
        website: form.website.trim() || null,
        regulationUrl: form.regulationUrl.trim() || null,
        mapUrl: form.mapUrl.trim() || null,
        imageUrl: form.imageUrl,
        organizingClubId: form.organizingClubId,
        timeZoneId: form.zoneId,
        isTest: form.isTest,
        resultsStatus: 'NOT_PUBLISHED',
      },
      direction: form.direction,
      punchingSystem: form.punchingSystem,
      startTimeMode: form.startTimeMode,
      startIntervalSeconds: form.startInterval,
      controlTimeMinutes: form.controlTimeMinutes ? parseInt(form.controlTimeMinutes, 10) : null,
      // Legacy-поле — политика для формата по умолчанию (для клиентов без формата на дистанции).
      overtimePolicy: formatRanksByScore(defaultFormat) ? form.scoreOvertimePolicy : form.timeOvertimePolicy,
      timeOvertimePolicy: form.timeOvertimePolicy,
      scoreOvertimePolicy: form.scoreOvertimePolicy,
      byChoiceMode: form.byChoiceMode,
      teamScoring: teamScoringRequest(form.teamScoring, hasScoreCourses),
      isFinishRegistration: !isPastEvent && form.isFinishRegistration,
      ...labyrinthRequestFields(form),
    })
    if (createResult.kind === 'error') return fail(createResult.message)

    const { savedDistanceIds } = progress.current

    // Дистанции, сохранённые прошлой попыткой и с тех пор удалённые из мастера, убираем и с сервера.
    const currentKeys = new Set(distances.map((d) => d.key))
    for (const [key, id] of [...savedDistanceIds]) {
      if (currentKeys.has(key)) continue
      const deleted = await distanceRepository.deleteDistance(id)
      if (deleted.kind === 'error') return fail(`Дистанции: ${deleted.message}`)
      savedDistanceIds.delete(key)
    }

    // Уже сохранённые дистанции отправляются со своим id — сервер обновит их, а не создаст новые.
    // Ответ приходит в порядке запроса -> сопоставляем по индексу.
    if (distances.length > 0) {
      const distRequests: SaveDistanceRequest[] = distances.map((d) => ({
        distanceId: savedDistanceIds.get(d.key) ?? null,
        competitionId,
        name: d.name,
        lengthMeters: d.lengthMeters,
        climbMeters: d.climbMeters,
        controlsCount: d.controlPoints.length,
        description: d.description ?? '',
        controlPoints: d.controlPoints,
        finishControlPoint: d.finishControlPoint,
        startControlPoint: d.startControlPoint,
        minControlsCount: d.minControlsCount ?? 0,
        direction: d.direction ?? INHERIT_FORMAT,
        byChoiceMode: d.byChoiceMode ?? INHERIT_FORMAT,
      }))
      const dr = await distanceRepository.saveDistances(distRequests)
      if (dr.kind === 'error') return fail(`Дистанции: ${dr.message}`)
      dr.data.forEach((saved, i) => savedDistanceIds.set(distances[i].key, saved.id))
    }

    // Импорт из IOF XML — сервер парсит файл сам и возвращает id в порядке Course-элементов.
    // Тот же файл повторно не импортируем; другой файл заменяет ранее импортированные дистанции.
    let imported = progress.current.imported
    if (imported != null && imported.content !== importXmlContent) {
      for (const d of imported.distances) {
        const deleted = await distanceRepository.deleteDistance(d.id)
        if (deleted.kind === 'error') return fail(`Импорт XML: ${deleted.message}`)
      }
      imported = null
      progress.current.imported = null
    }
    if (importXmlContent != null && imported == null) {
      const ir = await distanceRepository.importFromXml(competitionId, importXmlContent)
      if (ir.kind === 'error') return fail(`Импорт XML: ${ir.message}`)
      imported = { content: importXmlContent, distances: ir.data }
      progress.current.imported = imported
    }

    const distanceIdByKey = new Map(savedDistanceIds)
    imported?.distances.forEach((d, i) => distanceIdByKey.set(xmlCourseKey(i), d.id))

    const isLabyrinth = form.discipline === DISCIPLINE_LABYRINTH
    let savedGroupIds: number[] = []
    // Группы сохраняются одним запросом последними: при ошибке их можно отправить снова целиком.
    if (groups.length > 0) {
      const groupRequests: CreateGroupRequest[] = groups.map((g) => ({
        groupId: null,
        competitionId,
        title: g.title,
        gender: g.gender,
        minAge: g.minAge,
        maxAge: g.maxAge,
        // Лабиринт: дистанции групп — по заходам (сетка), у группы её нет.
        distanceId: isLabyrinth ? null : (distanceIdByKey.get(g.distanceKey) ?? null),
        maxParticipants: g.maxParticipants,
        timeLimitMinutes: g.timeLimitMinutes,
        scorePenaltyPerMinute: g.scorePenaltyPerMinute,
        maxLatenessMinutes: g.maxLatenessMinutes,
        teamCountedResults: g.teamCountedResults ?? 0,
      }))
      const gr = await groupRepository.saveGroups(groupRequests)
      if (gr.kind === 'error') return fail(`Группы: ${gr.message}`)
      savedGroupIds = gr.data.map((g) => g.groupId)
    }

    // Лабиринт: два зачётных захода с быстрым заполнением «одна дистанция захода на все группы»
    // (как в Android); дальше организатор правит их на вкладке «Заходы». Уже созданные не трогаем.
    let runsCount = 0
    if (isLabyrinth) {
      const existingRuns = await runRepository.getRuns(competitionId)
      runsCount = existingRuns.kind === 'success' ? existingRuns.data.runs.length : 0
      if (runsCount === 0) {
        const distanceIds = [...distanceIdByKey.values()]
        const runs = defaultLabyrinthRuns(savedGroupIds, distanceIds, LABYRINTH_DEFAULT_RUNS)
        const rr = await runRepository.saveRuns({ competitionId, ...runs })
        if (rr.kind === 'error') return fail(`Заходы: ${rr.message}`)
        runsCount = runs.runs.length
      }
    }

    analytics.trackEvent(
      AnalyticsEvents.createCompetitionFinished(
        competitionId,
        KIND_OF_SPORT,
        competitionFormat(form.direction, form.byChoiceMode),
        teamScoringAnalyticsValue(form.teamScoring),
        !isPastEvent && form.isFinishRegistration,
        isMixedFormat(distances, defaultFormat),
        form.discipline.toLowerCase(),
        runsCount,
        form.chipReuse,
        form.mispunchPolicy.toLowerCase(),
      ),
    )
    await queryClient.invalidateQueries({ queryKey: ['my-competitions'] })
    guard.allowLeave()
    navigate(isLabyrinth ? `/management/${competitionId}?tab=runs` : `/management/${competitionId}`)
  }

  const editedDistance = distanceDialog?.index != null ? distances[distanceDialog.index] : undefined
  const editedGroup = groupDialog?.index != null ? groups[groupDialog.index] : undefined

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col bg-bg text-fg">
      <header className="flex items-center gap-1 border-b border-outline-variant px-1 py-1">
        <BackButton onClick={goBack} />
        <h1 className="truncate text-lg font-medium">
          {isPastEvent ? 'Прошедшее' : 'Создать'} · {STEP_TITLES[step]} ({step + 1}/5)
        </h1>
      </header>

      {saving ? (
        <Loading />
      ) : (
        <div className="flex-1 overflow-y-auto p-4">
          <div className="flex flex-col gap-4">
            {step === 0 && isDebugEnvironment() && (
              <DebugTestToolsCard isTest={form.isTest} onIsTest={(isTest) => patchForm({ isTest })} onFill={fillTestData} />
            )}

            {step === 0 && (
              <BasicStep
                form={form}
                onPatch={patchForm}
                isPastEvent={isPastEvent}
                hasTimeCourses={hasTimeCourses}
                hasScoreCourses={hasScoreCourses}
              />
            )}
            {step === 1 && <RegistrationStep form={form} onPatch={patchForm} />}
            {step === 2 && <OrganizerStep form={form} onPatch={patchForm} myClubs={myClubs} />}
            {step === 3 && (
              <DistancesStep
                distances={distances}
                importXmlName={importXmlName}
                importedPreviews={importedPreviews}
                isPastEvent={isPastEvent}
                direction={form.direction}
                byChoiceMode={form.byChoiceMode}
                onAdd={() => setDistanceDialog({ index: null })}
                onEdit={(index) => setDistanceDialog({ index })}
                onRemove={removeDistance}
                onPickXml={handlePickXml}
                onClearXml={clearXml}
              />
            )}
            {step === 4 && (
              <GroupsStep
                groups={groups}
                groupsWithoutControlTime={groupsWithoutControlTime}
                distanceOptions={distanceOptions}
                isPastEvent={isPastEvent}
                distancesByRuns={form.discipline === DISCIPLINE_LABYRINTH}
                onAdd={() => setGroupDialog({ index: null })}
                onAddStandard={() => setShowStandardGroups(true)}
                onEdit={(index) => setGroupDialog({ index })}
                onRemove={(idx) => setGroups(groups.filter((_, i) => i !== idx))}
              />
            )}

            {step === 3 && distancesWithoutStartCp.length > 0 && (
              <ErrorMessage
                message={`У дистанций (${distancesWithoutStartCp.map((d) => d.name ?? 'без названия').join(', ')}) не указано стартовое КП — исправьте их`}
              />
            )}
            {error && <ErrorMessage message={error} />}
          </div>
        </div>
      )}

      {!saving && (
        <div className="flex items-center justify-between border-t border-outline-variant p-4">
          <button type="button" onClick={goBack} className="rounded-md border border-outline px-4 py-2 text-sm text-fg">
            ← Назад
          </button>
          <button
            type="button"
            disabled={!nextEnabled}
            onClick={goNext}
            className="rounded-md bg-primary px-4 py-2 text-sm text-on-primary disabled:opacity-50"
          >
            {step < 4 ? 'Далее' : 'Завершить'}
          </button>
        </div>
      )}

      {distanceDialog && (
        <DistanceDialog
          direction={form.direction}
          byChoiceMode={form.byChoiceMode}
          isStartCpRequired={form.startTimeMode === 'BY_START_STATION'}
          punchingSystem={form.punchingSystem}
          initial={editedDistance}
          guardsNavigation={false}
          onDismiss={() => setDistanceDialog(null)}
          onSave={(distance) => {
            const index = distanceDialog.index
            setDistances(index == null ? [...distances, distance] : distances.map((d, i) => (i === index ? distance : d)))
            setDistanceDialog(null)
          }}
        />
      )}
      {groupDialog && (
        <GroupDialog
          distanceOptions={distanceOptions}
          isScoreOForDistance={isScoreOForDistance}
          scoreOvertimePolicy={form.scoreOvertimePolicy}
          competitionControlTimeMinutes={form.controlTimeMinutes ? parseInt(form.controlTimeMinutes, 10) : null}
          competitionTeamCounted={form.teamScoring?.groupCountedResults ?? null}
          initial={editedGroup}
          distancesByRuns={form.discipline === DISCIPLINE_LABYRINTH}
          onDismiss={() => setGroupDialog(null)}
          onSave={(group) => {
            const index = groupDialog.index
            setGroups(index == null ? [...groups, group] : groups.map((g, i) => (i === index ? group : g)))
            setGroupDialog(null)
          }}
        />
      )}
      {showStandardGroups && (
        <StandardGroupsDialog
          distanceOptions={distanceOptions}
          existingTitles={groups.map((g) => g.title)}
          titles={form.discipline === DISCIPLINE_LABYRINTH ? LABYRINTH_GROUP_TITLES : STANDARD_GROUP_TITLES}
          preselectAll={form.discipline === DISCIPLINE_LABYRINTH}
          distancesByRuns={form.discipline === DISCIPLINE_LABYRINTH}
          onDismiss={() => setShowStandardGroups(false)}
          onConfirm={addStandardGroups}
        />
      )}
      {guard.isBlocked && <UnsavedChangesDialog onLeave={guard.leave} onStay={guard.stay} />}
    </div>
  )
}

function DebugTestToolsCard({
  isTest,
  onIsTest,
  onFill,
}: {
  isTest: boolean
  onIsTest: (value: boolean) => void
  onFill: () => void
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-tertiary/20 p-4">
      <span className="text-sm font-bold text-fg">DEBUG · инструменты отладки</span>
      <label className="flex items-center justify-between gap-2">
        <span className="flex flex-col">
          <span className="text-base text-fg">Тестовое соревнование</span>
          <span className="text-sm text-on-surface-variant">Скрыто из публичной ленты, видно только вам</span>
        </span>
        <input type="checkbox" checked={isTest} onChange={(e) => onIsTest(e.target.checked)} />
      </label>
      <button type="button" onClick={onFill} className="rounded-md bg-primary px-4 py-2 text-sm text-on-primary">
        Заполнить тестовыми данными
      </button>
    </div>
  )
}
