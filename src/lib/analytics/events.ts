export type AnalyticsParams = Record<string, string | number | boolean | null>

export interface AnalyticsEvent {
  name: string
  params?: AnalyticsParams
}

/**
 * Типобезопасный словарь продуктовых событий — зеркалит AnalyticsEvent.kt из competra-android
 * (те же имена и параметры), чтобы Web и Android сопоставлялись в одном отчёте.
 * Конвенции: имя — snake_case вида `<domain>_<action>`, категориальные значения — union-типы,
 * PII не передаём (email — только домен, серверные тексты ошибок — только категория).
 * Здесь только то, что есть в веб-клиенте; NFC/жеребьёвка Android-специфичны.
 */

export type AuthFailureReason = 'invalid_code' | 'network'
export type EventSource = 'list'
export type ParticipantAddMethod = 'manual' | 'import'
export type CreateCompetitionStep = 'common' | 'registration' | 'organizator' | 'distance' | 'groups'
export type LiveTrackMapMode = 'live' | 'archive'
export type ResultLinkSource = 'suggestion' | 'manual'
export type ResultUnlinkedBy = 'self' | 'organizer'
export type RegistrationTeamSource = 'club_team' | 'club' | 'protocol' | 'custom' | 'none'

export const AnalyticsEvents = {
  // Auth / Registration
  authLoginRequested: (emailDomain: string): AnalyticsEvent => ({
    name: 'auth_login_requested',
    params: { email_domain: emailDomain },
  }),
  authCodeSubmitted: { name: 'auth_code_submitted' } as AnalyticsEvent,
  authLoginSuccess: { name: 'auth_login_success' } as AnalyticsEvent,
  authLoginFailed: (reason: AuthFailureReason): AnalyticsEvent => ({
    name: 'auth_login_failed',
    params: { reason },
  }),
  registrationSubmitted: { name: 'registration_submitted' } as AnalyticsEvent,
  registrationSuccess: { name: 'registration_success' } as AnalyticsEvent,
  logout: { name: 'logout' } as AnalyticsEvent,

  // Events (просмотр / участие)
  eventOpened: (eventId: string, source: EventSource): AnalyticsEvent => ({
    name: 'event_opened',
    params: { event_id: eventId, source },
  }),
  eventFilterApplied: (filters: AnalyticsParams): AnalyticsEvent => ({
    name: 'event_filter_applied',
    params: filters,
  }),
  eventRegisterClicked: (eventId: string): AnalyticsEvent => ({
    name: 'event_register_clicked',
    params: { event_id: eventId },
  }),
  /** Регистрация на соревнование прошла; team_source — откуда взялась подпись команды. */
  eventRegistered: (eventId: string, teamSource: RegistrationTeamSource): AnalyticsEvent => ({
    name: 'event_registered',
    params: { event_id: eventId, team_source: teamSource },
  }),
  /** Зритель открыл онлайн-треки соревнования (вкладка «Онлайн-треки»). */
  eventLiveTracksOpened: (eventId: string): AnalyticsEvent => ({
    name: 'event_live_tracks_opened',
    params: { event_id: eventId },
  }),
  /** Зритель открыл карту треков дистанции: пока идут участники (live) или архив после финиша. */
  liveTrackMapOpened: (
    competitionId: string,
    distanceId: number,
    mode: LiveTrackMapMode,
  ): AnalyticsEvent => ({
    name: 'live_track_map_opened',
    params: { competition_id: competitionId, distance_id: distanceId, mode },
  }),

  // Create competition (центр)
  createCompetitionStarted: (kindOfSport: string): AnalyticsEvent => ({
    name: 'create_competition_started',
    params: { kind_of_sport: kindOfSport },
  }),
  createCompetitionStepCompleted: (step: CreateCompetitionStep): AnalyticsEvent => ({
    name: 'create_competition_step_completed',
    params: { step },
  }),
  /** В мастере выбран IOF XML с дистанциями (Mapper). */
  createCompetitionCoursesImported: (coursesCount: number): AnalyticsEvent => ({
    name: 'create_competition_courses_imported',
    params: { courses_count: coursesCount },
  }),
  /** В мастере добавлены группы из стандартного набора. */
  createCompetitionStandardGroupsAdded: (groupsCount: number): AnalyticsEvent => ({
    name: 'create_competition_standard_groups_added',
    params: { groups_count: groupsCount },
  }),
  /**
   * [format] — forward / marking / by_choice_score / by_choice_min_controls; [teamScoring] — none / groups / both;
   * [isFinishRegistration] — режим «Регистрация на финише».
   */
  createCompetitionFinished: (
    competitionId: string,
    kindOfSport: string,
    format: string,
    teamScoring: string,
    isFinishRegistration: boolean,
    /** Есть дистанция с форматом, отличным от формата соревнования. */
    mixedFormat: boolean,
    /** classic / labyrinth. */
    discipline = 'classic',
    /** Число заходов; 0 — без заходов. */
    runsCount = 0,
    chipReuse = false,
    /** disqualify / penalty. */
    mispunchPolicy = 'disqualify',
  ): AnalyticsEvent => ({
    name: 'create_competition_finished',
    params: {
      competition_id: competitionId,
      kind_of_sport: kindOfSport,
      format,
      team_scoring: teamScoring,
      is_finish_registration: isFinishRegistration,
      mixed_format: mixedFormat,
      discipline,
      runs_count: runsCount,
      chip_reuse: chipReuse,
      mispunch_policy: mispunchPolicy,
    },
  }),
  /** Открыт командный зачёт в результатах. */
  teamStandingsOpened: (competitionId: string): AnalyticsEvent => ({
    name: 'team_standings_opened',
    params: { competition_id: competitionId },
  }),
  competitionDeleted: (competitionId: string): AnalyticsEvent => ({
    name: 'competition_deleted',
    params: { competition_id: competitionId },
  }),
  participantAdded: (method: ParticipantAddMethod, outOfCompetition = false): AnalyticsEvent => ({
    name: 'participant_added',
    params: { method, out_of_competition: outOfCompetition },
  }),
  /** Организатор поставил или снял отметку «Вне конкурса» у существующего участника. */
  participantOutOfCompetitionChanged: (
    enabled: boolean,
    source: 'participant_list' | 'finish_read',
  ): AnalyticsEvent => ({
    name: 'participant_out_of_competition_changed',
    params: { enabled, source },
  }),
  /** Организатор отметил участника «Не стартовал» (DNS) — после старта вместо удаления. */
  participantDnsMarked: (competitionId: string): AnalyticsEvent => ({
    name: 'participant_dns_marked',
    params: { competition_id: competitionId },
  }),

  // Results
  resultsViewed: (eventId: string): AnalyticsEvent => ({
    name: 'results_viewed',
    params: { event_id: eventId },
  }),
  groupSplitsTableOpened: (groupId: string, competitionId: string): AnalyticsEvent => ({
    name: 'group_splits_table_opened',
    params: { group_id: groupId, competition_id: competitionId },
  }),
  raceGraphOpened: (groupId: string, competitionId: string): AnalyticsEvent => ({
    name: 'race_graph_opened',
    params: { group_id: groupId, competition_id: competitionId },
  }),
  scoreGraphOpened: (groupId: string, competitionId: string): AnalyticsEvent => ({
    name: 'score_graph_opened',
    params: { group_id: groupId, competition_id: competitionId },
  }),

  // Привязка вручную внесённых результатов к аккаунту
  /** Открыт экран «Мои результаты в протоколах» — сколько подсказок по имени нашлось. */
  resultLinkSuggestionsViewed: (count: number): AnalyticsEvent => ({
    name: 'result_link_suggestions_viewed',
    params: { count },
  }),
  /** Отправлена заявка на привязку — одно событие на соревнование. */
  resultLinkRequested: (competitionId: string, source: ResultLinkSource, count: number): AnalyticsEvent => ({
    name: 'result_link_requested',
    params: { competition_id: competitionId, source, count },
  }),
  resultLinkRequestCancelled: (competitionId: string): AnalyticsEvent => ({
    name: 'result_link_request_cancelled',
    params: { competition_id: competitionId },
  }),
  resultLinkRequestReviewed: (competitionId: string, approved: boolean): AnalyticsEvent => ({
    name: 'result_link_request_reviewed',
    params: { competition_id: competitionId, approved },
  }),
  resultUnlinked: (competitionId: string, by: ResultUnlinkedBy): AnalyticsEvent => ({
    name: 'result_unlinked',
    params: { competition_id: competitionId, by },
  }),

  // Profile
  profileEditSaved: { name: 'profile_edit_saved' } as AnalyticsEvent,
  /** Сохранены изменённые ЧСС макс / покоя; значения пульса не передаются. */
  profileHeartRateSaved: (hasMaxHeartRate: boolean, hasRestingHeartRate: boolean): AnalyticsEvent => ({
    name: 'profile_heart_rate_saved',
    params: { has_max_heart_rate: hasMaxHeartRate, has_resting_heart_rate: hasRestingHeartRate },
  }),
  accountDeletionRequested: { name: 'account_deletion_requested' } as AnalyticsEvent,
  accountDeletionSucceeded: { name: 'account_deletion_succeeded' } as AnalyticsEvent,
  accountDeletionFailed: (reason: string): AnalyticsEvent => ({
    name: 'account_deletion_failed',
    params: { reason },
  }),

  // Diary
  diaryWorkoutSaved: (
    sportType: string,
    status: string,
    isNew: boolean,
    hasHeartRate = false,
  ): AnalyticsEvent => ({
    name: 'diary_workout_saved',
    params: {
      sport_type: sportType.toLowerCase(),
      status: status.toLowerCase(),
      is_new: isNew,
      has_heart_rate: hasHeartRate,
    },
  }),
  diaryWorkoutDeleted: (sportType: string): AnalyticsEvent => ({
    name: 'diary_workout_deleted',
    params: { sport_type: sportType.toLowerCase() },
  }),
  /** Переключено «Список | Календарь» в дневнике (mode: list / calendar). */
  diaryViewModeChanged: (mode: 'list' | 'calendar'): AnalyticsEvent => ({
    name: 'diary_view_mode_changed',
    params: { mode },
  }),
  /** Сохранена плановая тренировка (source: calendar_day / editor). Текст задания не передаётся. */
  diaryPlannedSessionSaved: (
    sportType: string,
    workoutType: string,
    isNew: boolean,
    hasTargetIntensity: boolean,
    source: 'calendar_day' | 'editor',
  ): AnalyticsEvent => ({
    name: 'diary_planned_session_saved',
    params: {
      sport_type: sportType.toLowerCase(),
      workout_type: workoutType.toLowerCase(),
      is_new: isNew,
      has_target_intensity: hasTargetIntensity,
      source,
    },
  }),
  /** Тренировка привязана к плану (source: started_from_plan / save_prompt / detail). */
  diaryWorkoutLinkedToPlan: (
    source: 'started_from_plan' | 'save_prompt' | 'detail' | 'import',
  ): AnalyticsEvent => ({
    name: 'diary_workout_linked_to_plan',
    params: { source },
  }),
  /** Поставлен RPE (source: after_save / editor / import) — субъективная оценка, не данные о здоровье. */
  diaryWorkoutRpeSet: (rpe: number, source: 'after_save' | 'editor' | 'import'): AnalyticsEvent => ({
    name: 'diary_workout_rpe_set',
    params: { rpe, source },
  }),
  /**
   * Сохранена тренировка из файла FIT / GPX / TCX (этап 4а): новая или заменой трека и пульса у дубля. source_app —
   * производитель из файла (garmin / polar / suunto / coros / wahoo / strava / other), без него параметра нет.
   */
  diaryWorkoutImported: (
    format: string,
    sourceApp: string | null | undefined,
    isDuplicateReplace: boolean,
    hasHeartRate: boolean,
  ): AnalyticsEvent => ({
    name: 'diary_workout_imported',
    params: {
      format: format.toLowerCase(),
      ...(sourceApp ? { source_app: sourceApp } : {}),
      is_duplicate_replace: isDuplicateReplace,
      has_heart_rate: hasHeartRate,
    },
  }),
  /** Показана шторка RPE для тренировки-старта, созданной сервером из результатов (этап 3в). */
  diaryRaceWorkoutRpePrompted: (): AnalyticsEvent => ({ name: 'diary_race_workout_rpe_prompted', params: {} }),
  /** Открыта «Форма» (этап 3б); history_days — корзина длины истории, значения формы не передаются. */
  diaryFormOpened: (historyDays: '<42' | '42-180' | '>180'): AnalyticsEvent => ({
    name: 'diary_form_opened',
    params: { history_days: historyDays },
  }),
  /** Сохранён сезон (этап 3а). */
  diarySeasonSaved: (isNew: boolean): AnalyticsEvent => ({ name: 'diary_season_saved', params: { is_new: isNew } }),
  /** Сохранён блок плана (этап 3а); название и заметки не передаются. */
  diaryBlockSaved: (
    phase: string,
    weeksCount: number,
    hasTargetVolume: boolean,
    hasZoneTarget: boolean,
    isNew: boolean,
  ): AnalyticsEvent => ({
    name: 'diary_block_saved',
    params: {
      phase: phase.toLowerCase(),
      weeks_count: weeksCount,
      has_target_volume: hasTargetVolume,
      has_zone_target: hasZoneTarget,
      is_new: isNew,
    },
  }),
  /** «Пропущу» на плановой (этап 3г); заметка не передаётся. */
  diaryPlannedSessionSkipped: (reason: string): AnalyticsEvent => ({
    name: 'diary_planned_session_skipped',
    params: { reason: reason.toLowerCase() },
  }),
  /** Скопирована неделя плана (этап 3д). */
  diaryWeekCopied: (mode: 'replace' | 'append', sessionsCount: number): AnalyticsEvent => ({
    name: 'diary_week_copied',
    params: { mode, sessions_count: sessionsCount },
  }),
  /** Применён шаблон недели (этап 3д). */
  diaryTemplateApplied: (target: 'week' | 'block', sessionsCount: number): AnalyticsEvent => ({
    name: 'diary_template_applied',
    params: { target, sessions_count: sessionsCount },
  }),
  /** В «Статистике» выбран период (period: week / month / year). */
  diaryStatsPeriodChanged: (period: 'week' | 'month' | 'year'): AnalyticsEvent => ({
    name: 'diary_stats_period_changed',
    params: { period },
  }),

  // Clubs
  clubCreated: (clubId: string): AnalyticsEvent => ({ name: 'club_created', params: { club_id: clubId } }),
  clubUpdated: (clubId: string): AnalyticsEvent => ({ name: 'club_updated', params: { club_id: clubId } }),
  clubDeleted: (clubId: string): AnalyticsEvent => ({ name: 'club_deleted', params: { club_id: clubId } }),
  /** Нажата подсказка «такой клуб есть в Competra» под полем команды при регистрации на соревнование. */
  clubJoinHintClicked: (clubId: string): AnalyticsEvent => ({
    name: 'club_join_hint_clicked',
    params: { club_id: clubId },
  }),
  clubJoinRequested: (clubId: string): AnalyticsEvent => ({
    name: 'club_join_requested',
    params: { club_id: clubId },
  }),
  clubJoinRequestReviewed: (clubId: string, approved: boolean): AnalyticsEvent => ({
    name: 'club_join_request_reviewed',
    params: { club_id: clubId, approved },
  }),
  clubMemberRemoved: (clubId: string, isSelf: boolean): AnalyticsEvent => ({
    name: 'club_member_removed',
    params: { club_id: clubId, is_self: isSelf },
  }),
  clubMemberRoleChanged: (clubId: string, newRole: string): AnalyticsEvent => ({
    name: 'club_member_role_changed',
    params: { club_id: clubId, new_role: newRole.toLowerCase() },
  }),
  clubTeamCreated: (clubId: string): AnalyticsEvent => ({
    name: 'club_team_created',
    params: { club_id: clubId },
  }),

  // Rating
  ratingCreated: (ratingId: string, clubId: string): AnalyticsEvent => ({
    name: 'rating_created',
    params: { rating_id: ratingId, club_id: clubId },
  }),
  ratingCompetitionAdded: (ratingId: string, competitionId: string): AnalyticsEvent => ({
    name: 'rating_competition_added',
    params: { rating_id: ratingId, competition_id: competitionId },
  }),
  ratingGroupMappingConfirmed: (ratingId: string, competitionId: string): AnalyticsEvent => ({
    name: 'rating_group_mapping_confirmed',
    params: { rating_id: ratingId, competition_id: competitionId },
  }),
  ratingDeleted: (ratingId: string): AnalyticsEvent => ({
    name: 'rating_deleted',
    params: { rating_id: ratingId },
  }),
} as const
