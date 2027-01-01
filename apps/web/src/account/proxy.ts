// Account data through our own domain (ADR-0017): the browser calls /db/…, a Cloudflare Pages
// Function forwards an allowed request to Supabase. So the site keeps connect-src 'self', stays
// on the zero-rated hostname, and the Supabase key is added by the server, not shipped in pages.

/** Sign-in calls (Supabase Auth): one-time codes by email for now (ADR-0016 adds WhatsApp/SMS). */
const AUTH: Record<string, readonly string[]> = {
  otp: ['POST'],
  verify: ['POST'],
  token: ['POST'],
  logout: ['POST'],
  user: ['GET']
};

/**
 * Authenticator-app sign-in (foundations FO-a2): set up an app (POST factors), ask for a code and
 * check it (POST factors/<id>/challenge, factors/<id>/verify), or remove an unfinished set-up
 * (DELETE factors/<id>). The id must be a UUID; nothing else under factors/ goes through.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function mfaPath(method: string, parts: string[]): string | null {
  const [service, version, factors, id, step, ...more] = parts;
  if (service !== 'auth' || version !== 'v1' || factors !== 'factors' || more.length > 0)
    return null;
  if (id === undefined) return method === 'POST' ? 'auth/v1/factors' : null;
  if (!UUID.test(id)) return null;
  if (step === undefined) return method === 'DELETE' ? `auth/v1/factors/${id}` : null;
  if ((step === 'challenge' || step === 'verify') && method === 'POST')
    return `auth/v1/factors/${id}/${step}`;
  return null;
}

/** Database functions an adult or learner session may call; each checks its own rules (0010). */
export const RPC = new Set([
  'touch_adult',
  // Try it challenge stars (machines TI-14, migration 0208): a learner keeps their best stars.
  'record_challenge_stars',
  // Nuggets NG-d1 (migration 0536): a learner's tries at a Nugget, sent from the phone.
  'record_nugget_tries',
  // NG-e2a (migration 0556): a learner's best stars for the wall of fame's class boards.
  'record_nugget_stars',
  // NG-e2b (migrations 0556, 0564): wall names, the parent's switch, who sees a class board,
  // the board itself and the boards a learner may open.
  'set_nuggets_wall_name',
  'set_nuggets_wall_hidden',
  'set_class_nuggets_board',
  'nuggets_class_board',
  'my_nuggets_boards',
  // NG-e3a (migration 0565): a class board on a way and a time view.
  'nuggets_class_board_by',
  // NG-e3b1 (migration 0569): a learner's best time this week, and the fastest this week.
  'record_nugget_time',
  'nuggets_class_fastest',
  // NG-d2: the class's Where my class is stuck panel (counts only).
  'nuggets_class_stuck',
  // NG-h1 (migration 0544): the Nugget builder and the class's own Nuggets.
  'save_class_nugget',
  'delete_class_nugget',
  'my_class_nuggets',
  // Foundations FO-a2 (migration 0161): the Foundation console.
  'my_foundations',
  'foundation_audit',
  'save_foundation_centre',
  // Impact reporting IR-7b2b2b1 (migration 0578): a centre's city and suburb, and its suburbs' counts.
  'set_foundation_centre_place',
  'foundation_place_cells',
  'remove_foundation_centre',
  'create_centre_class',
  'move_centre_class',
  'set_foundation_branding',
  'foundation_brand',
  // Foundations FO-b1 (migration 0162): programmes.
  'save_foundation_programme',
  'set_programme_lessons',
  'assign_programme',
  'unassign_programme',
  'remove_foundation_programme',
  // FO-b2 (migration 0163): the learner's programme on their home page.
  'my_foundation_programme',
  'finish_foundation_lesson',
  // Foundations FO-c2 (migration 0164): sign off, take back, remove a foundation lesson.
  'sign_off_foundation_lesson',
  'unpublish_foundation_lesson',
  'remove_foundation_lesson',
  'sign_off_foundation_translation',
  'unpublish_foundation_translation',
  'remove_foundation_translation',
  // Foundations FO-d2 (migration 0168): problem reports, to the foundation admin and to us.
  'report_foundation_lesson',
  'foundation_lesson_reports_for_admin',
  'close_foundation_lesson_report',
  // Foundations FO-e2 (migration 0170): release requests and each lesson's release state.
  'ask_foundation_lesson_override',
  'foundation_lesson_release_state',
  // Foundations FO-f (migration 0171): AI drafts, behind the licence's switch, within caps.
  'ask_foundation_draft',
  'my_foundation_drafts',
  'foundation_drafting_usage',
  // Foundations FO-g1 (migration 0172): the foundation's own impact report.
  'foundation_impact_cells',
  // Foundations FO-g2 (migration 0173): the performance report on demand.
  'foundation_performance',
  'my_foundation_monthly_reports',
  'read_foundation_monthly_report',
  'record_foundation_export',
  'competition_running',
  // Modules MOD-c1 (migration 0180): what is switched off for the person, kept for offline.
  'my_modules',
  'org_modules',
  'org_module_units',
  'org_module_limits',
  'set_module_limit',
  'set_module_unit',
  'set_module_teacher_rule',
  'request_module',
  'class_modules',
  'set_class_module',
  'register_organisation',
  // FR-b3a: a foundation or outside organiser joins or leaves the partners register (0385).
  'set_partner_register',
  'partner_register_state',
  'add_staff',
  'create_staff_invitation',
  'accept_staff_invitation',
  'revoke_staff_invitation',
  'organisation_staff_list',
  'remove_staff',
  'create_class',
  'end_class',
  'rename_learner',
  'remove_from_class',
  'enrol_child',
  'link_child',
  'confirm_enrolment',
  'withdraw_consent',
  'delete_learner',
  'my_children_classes',
  'reset_learner_pin',
  // AP-c4 (migration 0414): the one-tap Reset in an *I forgot* notice.
  'reset_pin_for_ask',
  'revoke_learner_sessions',
  // AP-d1 (migration 0579): a parent or teacher signs one lost device out.
  'learner_device_list',
  'sign_out_learner_device',
  'cancel_pending_enrolment',
  'class_learner_status',
  'class_learner_ids',
  'my_staff_code',
  'create_sign_in_cards',
  'revoke_sign_in_cards',
  'set_badges_need_check',
  'my_family_class',
  'create_family_group',
  'enrol_into_family',
  'add_to_family',
  'create_guardian_invitation',
  'accept_guardian_invitation',
  'confirm_guardian',
  'family_invitations_waiting',
  'create_personal_learner',
  'my_personal_learner',
  'check_record',
  'revoke_badge',
  'verify_certificate',
  // Foundations FO-j (migration 0194): after an agreement ends, the family keeps or deletes.
  'my_foundation_exits',
  'answer_foundation_exit',
  'foundation_exit_by_token',
  'keep_foundation_exit_by_token',
  'foundation_leavers',
  'has_certificate_name',
  // M6: the parent's AI helper control (e) and the class switch (migration 0028).
  'set_helper_consent',
  'my_children_helper',
  'set_helper_allowed',
  'set_class_badge_wall',
  // Junior stories voices: the parent's consent and the learner's check (migration 0032).
  'set_voices_consent',
  // Parent engagement PE-b (migration 0062): the weekly question's channels and the inbox.
  'my_parent_settings',
  'save_parent_settings',
  'my_parent_messages',
  'reply_parent_message',
  'tell_teacher_help',
  'class_home_week',
  'set_class_home_week',
  'set_home_questions',
  'set_parent_notices',
  // PE-f (migration 0067): parent badges, the Home builder and Showcase ticks, sharing, the
  // shared badge page and the child's view.
  'my_parent_badges',
  'parent_home_built',
  'my_home_builds',
  'parent_showcase',
  'parent_badge_share',
  'parent_badge_unshare',
  'shared_parent_badge',
  'grown_up_badges',
  // PE-f3 (migration 0069): Try at home pages opened, counted anonymously.
  'count_home_view',
  // Impact reporting IR-1: gender and age band, places (migration 0037).
  'my_who',
  'set_my_who',
  'learners_to_answer',
  'learner_who',
  'set_learner_who',
  // Access and profile AP-b1 (migration 0394): the neutral age screen.
  'adult_age_state',
  'answer_adult_age',
  'set_organisation_place',
  // Impact reporting IR-2: the anonymous print counter and "I taught this" (migration 0038).
  'count_prints',
  'count_voice_plays',
  // AI Lab AI-26 (migration 0280): models trained, counted anonymously.
  'count_ai_models',
  // Guides GD-12 (migration 0269): guides opened, finished and skipped, counted anonymously.
  'count_guide_events',
  // Staff kit SK-1 (migration 0570): a staff Hello page's visits, totals only, signed out.
  'count_staff_page_view',
  // Impact reporting IR-8a (migration 0345): devices, lesson and tool use and learning actions,
  // counted anonymously (nothing while the use_counts switches are off).
  'count_use',
  'count_boards',
  'board_month_code',
  // Electronics lab EL-k (migration 0222): a board's label on a teacher's class kit.
  'board_label',
  // Kit store KS-a2 (migration 0127): the kits on sale (nothing while kit_store is off).
  'store_kits',
  // Kit store KS-a3 (migration 0128): quotes for signed-in adults.
  'create_quote',
  'quote_view',
  'my_quotes',
  // Kit store KS-b1/b2 (migration 0129): orders for signed-in adults.
  'create_order',
  'order_view',
  'my_orders',
  'cancel_my_order',
  // Kit store KS-d1 (migration 0131): no-fee schools ask for kits; sponsors see the open ones.
  'my_kit_request_schools',
  'request_kits',
  'withdraw_kit_request',
  'confirm_kit_delivery',
  'open_kit_requests',
  // Kit store KS-d2 (migration 0132): a sponsor pays for a school's request.
  'create_sponsor_order',
  // Newsletter NL-a2a (migration 0135): email subscriptions with double opt-in.
  'newsletter_subscribe',
  'newsletter_subscribe_whatsapp',
  'newsletter_confirm',
  'newsletter_unsubscribe',
  'my_newsletter',
  'newsletter_update_mine',
  // The Build TB-k2 (migration 0333): Send it again on the Check your email page.
  'newsletter_resend',
  // TB-k3 (migration 0334): Stop alerts from an alert email.
  'newsletter_stop_alerts',
  // NL-d1: the public archive (migration 0140), anyone signed in or not.
  'newsletter_archive',
  // NL-f: STEM Brief flipbook opens and PDF downloads, anonymous counts (migration 0380).
  'newsletter_flipbook_count',
  'count_school_prints',
  // Paper use PU-3: the SMT's paper and online view, and the estimate factors (0100).
  'school_paper',
  'paper_factor_list',
  // Competitions CPT-6: anonymous view counts, organiser statistics and the event cost (0059).
  'count_competition_view',
  'competition_statistics',
  'set_competition_cost',
  'record_taught',
  // Impact reporting IR-5: the teacher confidence check (migration 0041).
  'confidence_due',
  'answer_confidence',
  'my_children_voices',
  'my_voices',
  // Junior stories sets (migration 0033).
  'set_class_stories',
  'my_story_sets',
  // Try it challenges set for a class (migration 0210).
  'set_class_challenges',
  'my_challenge_sets',
  'mark_taught_on_paper',
  'unmark_taught_on_paper',
  'my_basics_done',
  // Board care first (BC-a2, migration 0270).
  'my_board_care_done',
  'record_my_board_care',
  // Sign-in lands on Junior (JT-c3a, migration 0274).
  'set_junior_landing',
  'my_landing',
  // Learn your way (LW-a3, migration 0310): the default way into lessons and the learning style.
  'my_lesson_way',
  'set_my_lesson_way',
  'set_my_start',
  // Paths for groups (LW-c3, migration 0313): a group's learning path.
  'set_class_path',
  'set_class_ages',
  // Term moves (allowances AL-b3, migration 0563): a school class moves to its new grade.
  'move_class_grade',
  // Asking for more past an allowance (allowances AL-c, migration 0566): Upgrade or Ask a sponsor.
  'request_allowance',
  // Foundation page Talk to us (migration 0315): anyone, while its legal switch is on.
  'submit_partner_enquiry',
  // Pilot interest page (PILOT-1, migration 0428): anyone, while its legal switch is on.
  'submit_pilot_interest',
  // Open designs OD-4, OD-5 (migration 0485): may this person open the library? Anyone asks.
  'open_designs_stopped',
  // Evaluation passes (AP-b6a, migration 0408): anyone with a pass's private link.
  'open_evaluation_pass',
  'my_group_paths',
  // Build together (BT-A2, migrations 0120 and 0121): circles, invitations, open rooms.
  'room_circles',
  'room_circle_members',
  'room_invite',
  'my_rooms',
  'class_rooms',
  'set_build_together_off',
  // Permission first (BT-D1, migration 0375): whether the class's teacher switched it on.
  'class_build_together',
  'build_together_on',
  // The in-app newsletter (newsletter NL-0, migration 0124).
  'news_issues',
  // The Build for learners: My magazines and the flipbook (TB-d1, migration 0327).
  'build_shelf',
  'build_issue',
  // The community project library's share screens (PL-a3, migrations 0143 and 0145).
  'library_can_share',
  'my_library_handins',
  'my_library_project',
  'library_share',
  'my_library_projects',
  'library_awaiting_approval',
  'library_parent_decide',
  'library_withdraw',
  'library_appeal',
  // Published projects for anyone (PL-b1, migration 0147).
  'library_public_list',
  'library_public_project',
  // Reviewed translations of titles and descriptions (PL-d2, migration 0158).
  'library_public_words',
  // Reactions on published projects (PL-c1, migration 0148).
  'library_reactions_of',
  'library_react',
  // Reports from signed-in adults (PL-c2; library_report, migration 0143).
  'library_report',
  // Remixes credit the original (PL-c3, migration 0150).
  'library_mark_remix',
  // Featured Maker badges (PL-c4b, migration 0152).
  'my_library_badges',
  // Maker levels, points and titles (PL-e1, migration 0153).
  'my_maker_card',
  // Top makers boards and a parent's hide (PL-e2, migration 0154).
  'library_boards',
  'my_children_boards',
  'library_board_hide',
  // Maker badge news (PL-e3a, migration 0155).
  'my_maker_news',
  'my_maker_news_seen',
  'news_latest',
  // Junior teacher observations (junior spec FR-15, migration 0031).
  'record_observation',
  'record_junior_check',
  'class_helper_count',
  // Teacher courses TPD-1 (migration 0043).
  'record_module_pass',
  'record_final_check',
  'give_course_feedback',
  // TPD-2 (migration 0044): practice reflections and the SACE number (saved via /cert/).
  'give_reflection',
  'my_sace_saved',
  'remove_sace_number',
  // Competitions CPT-1 (migration 0047): set-up, invitations, organisers, the list.
  'competitions_list',
  'my_competitions',
  'save_competition',
  'set_competition_status',
  'competition_for_code',
  'accept_competition_invitation',
  'remove_competition_group',
  'competition_groups_list',
  'set_competition_organiser',
  'competition_organisers_list',
  // CPT-2 (migration 0048): simulator entries. Scores are written only by /compete/ (ADR-0025).
  'competitions_to_enter',
  // Try it rounds (machines TI-c2d2, migrations 0212, 0213).
  'set_competition_challenge',
  'tryit_rounds_to_enter',
  'tryit_round_challenges',
  'my_competition_entries',
  // Handing in work (submissions SUB-1b, migration 0072).
  'hand_in',
  // Collect mode (SUB-2a, migration 0077): a teacher hands in for a learner or a team.
  'collect_hand_in',
  'my_storage',
  'my_hand_ins',
  'give_feedback',
  // The face blur switch (submissions SUB-1c2, migration 0076): read by the hand-in screen.
  'face_blur_on',
  'my_video_rules',
  // Photos per hand-in (modules MOD-g4bj, migration 0546): read by the hand-in screen.
  'my_photo_rules',
  'my_children_video',
  'my_children_build_gallery',
  'set_build_gallery_consent',
  // Voice for children in Build together (BT-C, migration 0259).
  'children_voice_notice',
  'my_children_build_voice',
  'set_build_voice_consent',
  // Ask to talk, the parent's Yes or No and the school's off switch (BT-D2, migration 0376).
  'my_room_voice_asks',
  'answer_room_voice_ask',
  'set_children_voice_off',
  // AI-h1: the camera trainer's gate, the parent's consent and the class switch (migration 0321).
  'ai_camera_check',
  'ai_camera_notice',
  'my_children_ai_camera',
  'set_ai_camera_consent',
  'set_class_ai_camera',
  // AI-g1: the sound trainer's gate, the parent's consent and the class switch (migration 0318).
  'ai_sound_check',
  'ai_sound_notice',
  'my_children_ai_sound',
  'set_ai_sound_consent',
  'set_class_ai_sound',
  'set_video_consent',
  // AI checks of hand-ins (submissions SUB-4a, migrations 0223, 0224).
  'set_ai_checks_consent',
  'my_children_ai_checks',
  'my_hand_in_checks',
  'appeal_ai_check',
  // Formal assessment enrolment (assessment ASM-3a, migration 0078): the principal's choices.
  'formal_statement_version',
  'formal_status',
  'formal_log',
  'accept_formal',
  'set_admission_numbers',
  'withdraw_formal',
  // The programme of assessment and the school assessment plan (ASM-4a, migration 0079).
  'save_programme',
  'submit_programme',
  'approve_programme',
  'return_programme',
  'publish_plan',
  'school_programmes',
  'my_assessment_plans',
  // The district's agreement (ASM-3b, migration 0080): the principal's side, and the district's
  // page, which works with the emailed link and no account.
  'request_district_agreement',
  'set_ai_options',
  'district_status',
  'district_view',
  'district_decide',
  // Formal tasks (ASM-4b1, migration 0081).
  'save_task',
  'submit_task',
  'moderate_task',
  'task_ai_findings_for',
  'marking_ai_state',
  'marking_ai_report',
  'request_ai_marking_review',
  'respond_ai_marking',
  'agree_ai_mark',
  'scans_open',
  'script_scans_for',
  'delete_script_scan',
  'agree_ai_finding',
  'programme_tasks',
  'publish_task_brief',
  'allocate_task',
  'remove_allocation',
  'set_learner_option',
  'set_allocation_lab_guide',
  'class_formal_tasks',
  'my_formal_tasks',
  'my_robot_name',
  'learner_robot_name',
  'my_children_robot_names',
  'my_children_picture_names',
  'learner_picture_name',
  'set_picture_name',
  'save_school_rubric',
  'delete_school_rubric',
  'school_rubrics',
  // Formal hand-ins (SUB-3a, migration 0084).
  'hand_in_task',
  // A solved Try it challenge handed in (migration 0211).
  'hand_in_challenge',
  // Remote build challenges: team hand-ins and what judges see (SUB-4d, migration 0255).
  'hand_in_competition',
  'competition_hand_ins',
  'competition_ai_first_scores',
  'competition_gallery_public',
  'competition_gallery_state',
  'competition_gallery_queue',
  'set_competition_gallery',
  'review_gallery_entry',
  'remove_gallery_entry',
  'my_competition_hand_ins',
  'my_remote_builds',
  'collect_task',
  'save_mark',
  'release_marks',
  'task_marks_for',
  'task_marking',
  'class_marks',
  'save_subject_entry',
  'my_subject_entries',
  'class_subject_entries',
  'sign_off_term',
  'school_term_entries',
  'task_signoff_state',
  'request_mark_change',
  'sign_off_marks',
  'decide_mark_change',
  'school_signoffs',
  'school_mark_changes',
  // Moderation by people at school (ASM-6c1, migration 0094).
  'moderation_candidates',
  'start_moderation',
  'save_moderation_mark',
  'sign_moderation',
  'moderation_done',
  'task_moderations',
  // Moderators outside the school (ASM-6c2, migration 0095): links made by the SMT, and the
  // moderator's page (the link's secret is the permission; the database checks the legal switch).
  'create_moderator_link',
  'school_moderator_links',
  'revoke_moderator_link',
  'moderation_pack',
  'link_moderation_mark',
  'link_sign_moderation',
  // The teacher file (ASM-6d, migration 0096): the whole file by Learner ID, intervention notes
  // and the evidence appendix.
  'teacher_file',
  'teacher_file_evidence',
  'add_intervention_note',
  'class_intervention_notes',
  'delete_intervention_note',
  // The irregularity log (ASM-6e1, migration 0097): teachers record, the SMT reads and decides.
  'record_irregularity',
  // Formal records kept 5 years (ASM-6e2, migration 0134): the principal's archive.
  'formal_archive',
  'decide_irregularity',
  'school_irregularities',
  'held_marks',
  // Legal switches (migration 0091): may a page offer a lawyer-gated feature?
  'legal_switch_on',
  // Board register (EL-k1, migration 0218): only while `board_register` is on.
  'board_register_open',
  'board_seen',
  'org_boards',
  // Lost and stolen boards (EL-l1, migration 0337).
  'report_org_board',
  'update_org_board_report',
  'report_board_by_code',
  'my_board_reports',
  'update_my_board_report',
  'ask_board_return',
  'withdraw_board_return',
  'answer_board_return',
  'board_return_contact',
  'board_return_id',
  // Admission numbers (ASM-6b3, migration 0093): which learners have one, never the number.
  'class_admission_state',
  'my_marks',
  'lock_hand_in',
  'hand_in_intact',
  'reopen_task',
  'task_hand_ins',
  // Competition reruns (CPT-2b, migration 0071).
  'my_runs_being_checked',
  'reruns_waiting',
  'record_organiser_rerun',
  'competition_rerun_checks',
  'decide_rerun',
  'competition_entry_counts',
  'set_competition_attempts',
  // Competitions CPT-3: leaderboards, teams, parents hiding a nickname.
  'competition_leaderboard',
  'team_competitions',
  'competition_teams_list',
  'save_competition_team',
  'remove_competition_team',
  'rename_competition_team',
  'set_leaderboard_hidden',
  // Competitions CPT-4: real-robot events (judges and judged runs).
  'save_judge_scores',
  'judge_competition',
  'competition_scoring',
  // Event builder EV-e part 2b: qualifying ranking and knockout.
  'competition_event_results',
  'record_knockout_heat',
  // Event builder EV-f: the branding pack.
  'competition_branding_of',
  'set_competition_branding',
  // EV-f part 2: the organiser's exports.
  'competition_event_exports',
  // EV-f part 3d: event terms and conditions.
  'event_terms_for',
  'accept_event_terms',
  'set_competition_extra_terms',
  'competitions_to_judge',
  'judge_scores_list',
  'competition_judge_choices',
  'set_competition_judge',
  'set_competition_two_judges',
  // Competitions CPT-5: results, appeals and certificates.
  'competition_results_state',
  'confirm_competition_results',
  'reopen_competition_results',
  'my_class_competitions',
  'lodge_competition_appeal',
  'decide_competition_appeal',
  'competition_appeals_list',
  'my_children_competition_awards',
  // Competitions CPT-4b: event day.
  'set_event_day',
  'set_screen_details',
  'check_in_team',
  // Event builder EV-h: event passes and QR check-in.
  'my_event_passes',
  'event_pass_keys',
  'record_pass_scans',
  'event_desk_key',
  'self_check_in',
  'cancel_event_pass',
  'runs_check_in',
  'set_passes_unlock',
  'my_pass_state',
  'event_attendance',
  // Event builder EV-i: tickets (migration 0284). Orders are made only through /shop/.
  'event_tickets',
  'ticket_order_by_link',
  'my_waitlist_place',
  'cancel_ticket_order',
  'my_ticket_orders',
  'event_ticket_setup',
  'save_ticket_type',
  // The Follow ticket (event builder EV-FO-b3c; migration 0389).
  'set_follow_ticket',
  'set_event_follow_access',
  'set_ticket_fee_payer',
  'set_host_booking_fee',
  // A host's own payment account (event builder EV-PAY-b; migration 0471): never its keys.
  'my_pay_account',
  'unlink_my_pay_account',
  // The host named as seller (event builder EV-PAY-e2; migration 0514).
  'save_seller_details',
  'event_ticket_orders',
  // Door sales and cash-up (event builder EV-43, EV-44; migration 0286).
  'door_sales_setup',
  'record_door_sales',
  'door_sale_link',
  'door_sale_state',
  'record_cash_entry',
  'my_door_cashup',
  'close_door_cashup',
  'event_door_cashups',
  // Refunds, transfers and the organiser's dashboard (event builder EV-45, EV-49; migration 0287).
  // Card refunds are recorded only by the shop service (service role), never through /db/.
  'request_ticket_refund',
  'transfer_ticket',
  'ticket_transfer_view',
  'claim_ticket_transfer',
  'event_refund_rule',
  'event_services_menu',
  'event_services_quote',
  'place_event_services_order',
  'cancel_event_services_order',
  'event_services_order_event',
  'event_services_order_place',
  'cohost_services_menu',
  'place_cohost_services_order',
  'cancel_cohost_services_order',
  'my_event_templates',
  'save_my_event_template',
  'delete_my_event_template',
  // EV-k2a: the programme and stream link blocks (migration 0294).
  'event_programme',
  'events_with_programme',
  'save_event_room',
  'delete_event_room',
  'save_event_session',
  'delete_event_session',
  'make_event_slots',
  'set_event_stream',
  'book_event_session',
  'cancel_session_booking',
  'my_session_bookings',
  'event_now_next',
  // EV-FO: follow this event remotely (migration 0356).
  'event_follow',
  'events_with_follow',
  // EV-FO-b1: announcements and the Follow page's anonymous count (migration 0357).
  'post_event_announcement',
  'delete_event_announcement',
  'count_event_follow',
  // EV-FO-b2: follow a team, its notes in the inbox (migration 0379).
  'event_follow_teams',
  'follow_event_team',
  'my_event_team_follows',
  // EV-ME-a: My event for learners, the organiser's on deck count (migration 0392).
  'my_events',
  'my_event',
  'event_on_deck_teams',
  'set_on_deck_teams',
  // EV-ME-b: reminders to the learner in the app and their inbox (migration 0403).
  'my_event_reminders',
  'my_event_notices',
  'read_my_event_notices',
  // EV-ME-c1: notices to the team's adults, the day-before times (migration 0404).
  'event_day_before_times',
  'set_event_day_before_times',
  'my_event_slot_notices',
  'set_event_slot_notices',
  // EV-k3e: the hackathon block (migration 0300).
  'event_hackathon',
  'events_with_hackathon',
  'save_hackathon',
  'set_hackathon_strength',
  // EV-k3f: its demo slots (migration 0301).
  'event_demo_slots',
  'make_demo_slots',
  'delete_demo_slot',
  'book_demo_slot',
  // EV-k3g: merchandise and donations (migration 0302).
  'event_sales',
  'events_with_sales',
  'save_merch_item',
  'set_event_donations',
  'sale_order_create',
  'cancel_sale_order',
  'mark_sale_collected',
  'sale_order_event',
  // EV-k3h: sponsor packages (migration 0303).
  'event_sponsor_packages',
  'events_with_sponsor_packages',
  'save_sponsor_package',
  'delete_sponsor_package',
  'set_package_sponsor',
  // EV-l1: shared templates (migration 0304).
  'my_shared_templates',
  'offer_event_template',
  'take_down_my_shared_template',
  'listed_event_templates',
  'count_shared_template_use',
  // EV-l2a: co-hosted events (migration 0305).
  'event_cohosts',
  'invite_cohost',
  'remove_cohost',
  'join_as_cohost',
  'leave_cohost',
  'set_brand_lead',
  'my_cohosted_events',
  'cohost_report',
  'event_hosts',
  // EV-l4: ring-fence levels (migration 0307).
  'foundation_event_levels',
  // EV-k3d: the post-event impact report block (migration 0299).
  'event_impact',
  'event_impact_public',
  'events_with_impact',
  'save_impact_story',
  'publish_event_impact',
  // EV-k3c: the feedback survey block (migration 0298).
  'event_feedback',
  'events_with_feedback',
  'save_feedback_question',
  'delete_feedback_question',
  'set_feedback_open',
  'answer_feedback',
  // EV-k3b: the volunteer shifts block (migration 0297).
  'event_shifts',
  'event_names_request',
  'ask_event_names',
  'withdraw_event_names',
  'my_children_event_names',
  'answer_event_names',
  // The Build TB-f1: a parent's one yes for their child's first name (migration 0335).
  'my_children_newsletter_names',
  'answer_newsletter_names',
  'events_with_shifts',
  'save_event_shift',
  'delete_event_shift',
  'take_shift',
  'give_up_shift',
  'set_shift_person',
  // EV-k3a: the exhibition block (migration 0296).
  'exhibition',
  'events_with_exhibition',
  'save_event_stand',
  'delete_event_stand',
  'save_stand_criterion',
  'delete_stand_criterion',
  'score_stand',
  'set_peoples_choice',
  'publish_stand_results',
  'my_stand_votes',
  'vote_stand',
  // EV-SF-a: medal bands (migration 0411).
  'save_medal_bands',
  // EV-SF-b1: the project judging rubric (migration 0412).
  'save_project_rubric',
  'save_criterion_weight',
  'set_rubric_mode',
  'moderate_stand',
  'lock_stand_results',
  // EV-SF-c1: the document checklist (migration 0421).
  'save_document_checklist',
  'tick_stand_document',
  // EV-SF-c2: a project's documents handed in before the event (migration 0435).
  'hand_in_stand_document',
  'my_project_documents',
  'events_with_my_documents',
  // EV-SF-d1: levels that feed the next one (migration 0436).
  'event_rounds',
  'make_next_round_code',
  'link_next_round',
  'unlink_next_round',
  'save_next_round_rule',
  'invite_next_round',
  'my_next_round_invites',
  'answer_next_round',
  // EV-SF-e: the table plan (migration 0440).
  'table_plan',
  'save_table_plan_halls',
  'set_project_category',
  'place_project',
  'auto_place_projects',
  'my_project_tables',
  // EV-SF-f: the judging-hall rule (migration 0441).
  'hall_closures',
  'save_hall_closures',
  'hall_scans',
  'my_pass_halls',
  // EV-SF-g2c: projects from different schools (migration 0460).
  'make_team_partner_code',
  'team_partner_event',
  'join_team_partner',
  'leave_team_partner',
  'my_team_partners',
  // EV-VA-a: voice announcements on the big screen (migration 0459).
  'event_voice',
  'set_event_voice',
  // EV-VA-b1: programme announcements read aloud (migration 0464).
  'save_event_voice_announcement',
  'delete_event_voice_announcement',
  'play_event_voice_announcement',
  'set_refund_rule',
  'organiser_refund',
  'mark_ticket_refund_done',
  'door_refund',
  'event_ticket_dashboard',
  'event_payout_lines',
  'cohost_ticket_dashboard',
  'cohost_payout_lines',
  'mark_ticket_invoice_paid',
  'give_tickets',
  'add_walk_in_team',
  'inspect_robot',
  'build_competition_schedule',
  'swap_schedule_slots',
  'competition_event_day',
  'competition_display',
  'set_match_rules',
  'draw_match_groups',
  'draw_knockout',
  'save_match_results',
  'competition_bracket',
  'save_judging_panel',
  'remove_judging_panel',
  'set_judge_panel',
  'build_judging_sessions',
  'save_special_award',
  'remove_special_award',
  'decide_special_award',
  'save_judge_note',
  'competition_judging',
  'competition_deliberation',
  'team_feedback',
  'pass_volunteer_training',
  // CPT-7: sponsors and prizes (migration 0057).
  'competition_sponsor',
  'prizes_for',
  'save_prize',
  'remove_prize',
  'confirm_prize_handover',
  'my_volunteer_training',
  'my_volunteer_roles',
  'set_volunteer_roles',
  'competition_volunteers',
  // Event builder EV-c (migrations 0103, 0104): guest teams, behind the guest_teams legal switch.
  'event_setup',
  'set_event_settings',
  'guest_event',
  'my_guest_teams',
  'guest_team_members',
  'record_guest_consent',
  'guest_teams_for',
  'decide_guest_team',
  'renew_guest_teams',
  // EV-30 (migration 0105): the published template a draft event runs from.
  'set_competition_template',
  // Live help sessions, the learner's page (LS-3b; migrations 0236, 0237). Joining goes through
  // the session service on /live/api/, the only holder of the media server's key.
  'live_my_sessions',
  'live_leave',
  'live_hand',
  'live_my_hand',
  'live_hand_on',
  'live_ask',
  'live_questions_for',
  // The coach studio (LS-4a; migrations 0236 to 0238): scheduling, the waiting room, people,
  // hands, questions and the session's switches. Remove, end and the mic go through /live/api/.
  'live_schedule',
  'live_cancel',
  'live_admit',
  'live_control',
  'live_people_in',
  'live_hands',
  'live_hand_down',
  'live_question_set',
  // Recording (LS-REC2b, migration 0494): the studio's shared code, kept only while recording.
  'live_recording_code',
  // The recording sign and button on every screen of a session (LS-REC3, migration 0474).
  'live_recording_notice',
  // Session recordings for the organisation's teachers and coaches (LS-REC4b1, migration 0474);
  // playing goes through /live/api/replay, which audits it.
  'live_recordings_list',
  // Captions for a replay, added by the organisation's teachers or the coach (LS-REC4b2c1,
  // migration 0518; audited); they are read with the replay through /live/api/replay.
  'live_recording_captions_set',
  'live_session_set',
  'live_mics',
  'live_studio_state',
  'live_cohost_choices',
  'live_names_class',
  'live_class_learners',
  'live_cam_new',
  'live_cams_of',
  // Safeguarding on the site (LS-7c1; migration 0241): Report a problem and Coach with us.
  'live_report',
  'live_coach_apply',
  'live_coach_status',
  // Live session reminders by WhatsApp, the parent's switch (LS-7c2; migration 0242).
  'my_live_reminders',
  'save_live_reminders',
  // Inventory (IN-a2; migration 0243): kits, parts and consumables for adults only.
  'inventory_list',
  'inventory_save',
  'inventory_count',
  'inventory_care',
  'inventory_clear_flag',
  'inventory_remove',
  'inventory_stocktake_start',
  'inventory_stocktake_finish',
  'inventory_alert_seen',
  'inventory_boards',
  'inventory_board_spare',
  'inventory_sign_out',
  'inventory_sign_in',
  'inventory_reorder_on',
  // The staff inbox: running-low alerts for the organisation's admins (IN-a3a; migration 0389).
  'my_staff_messages',
  'staff_messages_read',
  // Staff notices by email, by opt-in per kind (IN-a3b; migration 0391).
  'my_staff_notice_email',
  'set_staff_notice_email',
  // My inventory stored by Robots For All, for adults who choose it (IN-c2; migration 0245).
  'my_inventory_get',
  'my_inventory_store',
  'my_inventory_put',
  'my_inventory_remove',
  'my_inventory_keep_on_phone'
]);

/** Tables the account pages read (row-level security decides which rows). */
export const TABLES = new Set([
  'adults',
  'foundation_centres',
  'foundation_programmes',
  'foundation_programme_lessons',
  'foundation_programme_assignments',
  'foundation_lessons',
  'foundation_lesson_translations',
  // Foundations FO-e1 (migration 0169): the foundation's staff read their licence and switches.
  'foundation_licences',
  'organisations',
  'organisation_staff',
  'classes',
  'class_staff',
  'learners',
  'learner_guardians',
  'class_learners',
  'consents',
  'pending_enrolments',
  'sheet_records',
  // Try it challenge stars (machines TI-14, migration 0208): written only through the RPC below.
  'challenge_stars',
  'badge_awards',
  'staff_invitations',
  'family_invitations',
  'junior_observations',
  'junior_checks',
  'class_story_sets',
  'class_challenge_sets',
  // NG-h1: a class's own Nuggets (row-level security: its staff only).
  'class_nuggets',
  'taught_on_paper',
  'course_module_passes',
  'course_final_checks',
  // Handed-in work (submissions SUB-1d): row-level security shows a teacher their class's only.
  'submissions',
  'submission_items',
  'submission_feedback',
  'submission_ai_checks'
]);

/** Tables a session may write directly: only a learner's own sheet records (ADR-0014). */
const WRITABLE = new Set(['sheet_records']);

/**
 * The Supabase path for an allowed request, or null. `path` is what follows /db/, e.g.
 * "auth/v1/otp" or "rest/v1/rpc/create_class".
 */
export function allowedPath(method: string, path: string): string | null {
  const parts = path.split('/').filter(Boolean);
  if (parts.some((p) => p === '..' || p.includes('%'))) return null;
  const mfa = mfaPath(method, parts);
  if (mfa) return mfa;
  const [service, version, first, second, ...more] = parts;
  if (version !== 'v1' || more.length > 0) return null;
  if (service === 'auth' && first && second === undefined) {
    return AUTH[first]?.includes(method) ? `auth/v1/${first}` : null;
  }
  if (service !== 'rest' || !first) return null;
  if (first === 'rpc') {
    return method === 'POST' && second && RPC.has(second) ? `rest/v1/rpc/${second}` : null;
  }
  if (second !== undefined || !TABLES.has(first)) return null;
  if (method === 'GET') return `rest/v1/${first}`;
  if ((method === 'POST' || method === 'PATCH') && WRITABLE.has(first)) return `rest/v1/${first}`;
  return null;
}

/** Request headers passed on: never cookies or anything identifying beyond the session token. */
export const FORWARDED_HEADERS = [
  'authorization',
  'content-type',
  'accept',
  'prefer',
  'range',
  'accept-profile',
  'content-profile'
] as const;

/** What Cloudflare tells a Function about where a request came from (request.cf). */
export interface RequestArea {
  country?: unknown;
  region?: unknown;
  city?: unknown;
}

/**
 * The x-rfa-area header for the database (impact reporting IR-31, migration 0343): the request's
 * country, region and city as JSON, with anything outside plain ASCII escaped so the header stays
 * valid. Null when Cloudflare gave no country. The database counts the area and drops it.
 */
export function areaHeader(cf: RequestArea | undefined): string | null {
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 60) : null);
  const country = text(cf?.country);
  if (!country || !/^[A-Z]{2}$/.test(country)) return null;
  const json = JSON.stringify({ country, region: text(cf?.region), city: text(cf?.city) });
  return json.replace(
    /[^\x20-\x7e]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
}
