// RealtimeKit presets used by the webinars app.
//
//   webinar_presenter          host, co-hosts, course staff, admins: on stage, can accept
//                              stage requests, can start plugins (unused: the whiteboard is our own)
//   webinar_presenter_noboard  same, but plugins (whiteboard) off: class has whiteboard disabled
//   webinar_viewer             students: mic/camera/screen off; can "raise hand" (request the
//                              stage). Allowed up, a student may use the mic only: their
//                              camera never reaches the stage or the recording, so video is
//                              NOT_ALLOWED here and RealtimeKit refuses it, not only our UI.
//                              Students start in the waiting room until a teacher admits them.
//   webinar_viewer_nochat      same, but cannot send chat messages: class has chat disabled
//
// The per-class toggles features.chat / features.whiteboard pick the preset at join time, so
// RealtimeKit itself enforces them (not only the UI). A token keeps its preset until it
// expires, so changing a toggle during a live class applies to the next join.
//
// Apps created in the Cloudflare dashboard already have presets with these names. The setup
// (POST /api/realtimekit/setup, the cron health check, first meeting of a Worker) creates them
// from the definitions below when missing, and updates existing ones whenever PRESETS_VERSION
// changes, so production picks up tuning changes.
//
// Tuned for 100-300 viewers per class: viewers decode at most 6 videos on desktop / 4 on
// mobile; cameras send 20 fps (simulcast), screen share 10 fps (readable scrolling, light on
// CPU). Viewers keep the participant list: the class roster is useful and the client only
// renders it when the panel is open.

/** Bump when a definition below changes */
export const PRESETS_VERSION = '2026-12-21.voice-only'

export const PRESENTER_PRESET = 'webinar_presenter'
export const VIEWER_PRESET = 'webinar_viewer'
export const PRESENTER_NO_BOARD_PRESET = 'webinar_presenter_noboard'
export const VIEWER_NO_CHAT_PRESET = 'webinar_viewer_nochat'

type Features = { chat?: boolean | null; whiteboard?: boolean | null } | null | undefined

/** Preset for a role, honouring the class's chat / whiteboard toggles (both default on). */
export const presetFor = (role: 'presenter' | 'viewer', features: Features): string => {
  if (role === 'presenter') {
    return features?.whiteboard === false ? PRESENTER_NO_BOARD_PRESET : PRESENTER_PRESET
  }
  return features?.chat === false ? VIEWER_NO_CHAT_PRESET : VIEWER_PRESET
}

type Produce = 'ALLOWED' | 'NOT_ALLOWED' | 'CAN_REQUEST'

const ui = {
  design_tokens: {
    border_radius: 'rounded',
    border_width: 'thin',
    spacing_base: 4,
    theme: 'dark',
    colors: {
      background: {
        600: '#222222',
        700: '#1f1f1f',
        800: '#1b1b1b',
        900: '#181818',
        1000: '#141414',
      },
      brand: { 300: '#844d1c', 400: '#9d5b22', 500: '#b56927', 600: '#d37c30', 700: '#d9904f' },
      danger: '#FF2D2D',
      success: '#62A504',
      text: '#EEEEEE',
      text_on_brand: '#EEEEEE',
      video_bg: '#191919',
      warning: '#FFCD07',
    },
  },
}

const definition = (
  name: string,
  presenter: boolean,
  opts: { chat?: boolean; plugins?: boolean } = {},
) => {
  const chat = opts.chat !== false
  const plugins = presenter && opts.plugins !== false
  const produce: Produce = presenter ? 'ALLOWED' : 'CAN_REQUEST'
  const video: Produce = presenter ? 'ALLOWED' : 'NOT_ALLOWED'
  return {
    name,
    config: {
      view_type: 'WEBINAR',
      max_screenshare_count: 1,
      max_video_streams: presenter ? { desktop: 9, mobile: 4 } : { desktop: 6, mobile: 4 },
      media: {
        video: { quality: 'hd', frame_rate: 20, simulcast: true },
        screenshare: { quality: 'hd', frame_rate: 10 },
      },
    },
    permissions: {
      stage_enabled: true,
      stage_access: produce,
      accept_stage_requests: presenter,
      can_accept_production_requests: presenter,
      accept_waiting_requests: presenter,
      can_change_participant_permissions: presenter,
      can_edit_display_name: false,
      can_livestream: false,
      can_record: presenter,
      can_spotlight: presenter,
      disable_participant_audio: presenter,
      disable_participant_screensharing: presenter,
      disable_participant_video: presenter,
      hidden_participant: false,
      kick_participant: presenter,
      pin_participant: presenter,
      show_participant_list: true,
      is_recorder: false,
      recorder_type: 'NONE',
      // Students wait until a teacher (accept_waiting_requests) lets them in. SKIP_ON_ACCEPT:
      // a host's permission is needed only the first time (Dyte/RealtimeKit docs:
      // "skipOnAccept"); ON_PRIVILEGED_USER_ENTRY would let everyone in as soon as a teacher is
      // there. Teachers' clients also re-admit a student they already let in this session
      // (WaitingRoom.tsx useAdmission), in case RealtimeKit asks again. Teachers never wait.
      waiting_room_type: presenter ? 'SKIP' : 'SKIP_ON_ACCEPT',
      media: {
        audio: { can_produce: produce },
        video: { can_produce: video },
        screenshare: { can_produce: presenter ? 'ALLOWED' : 'NOT_ALLOWED' },
      },
      chat: {
        public: { can_send: chat, text: chat, files: chat && presenter },
        private: { can_send: chat, can_receive: chat, text: chat, files: chat && presenter },
      },
      plugins: {
        can_start: plugins,
        can_close: plugins,
        can_edit_config: plugins,
        config: {},
      },
      polls: { can_create: presenter, can_vote: true, can_view: true },
      connected_meetings: {
        can_alter_connected_meetings: false,
        can_switch_connected_meetings: false,
        can_switch_to_parent_meeting: false,
      },
    },
    ui,
  }
}

export const presetDefinitions = [
  definition(PRESENTER_PRESET, true),
  definition(PRESENTER_NO_BOARD_PRESET, true, { plugins: false }),
  definition(VIEWER_PRESET, false),
  definition(VIEWER_NO_CHAT_PRESET, false, { chat: false }),
]
