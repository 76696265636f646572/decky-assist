from lib.voice_vad import (
    VOICE_CALIBRATION_MS,
    create_vad_state,
    tick_vad,
)


def _run_noise_calibration(state, *, noise_rms: float = 0.03, noise_peak: float = 0.04):
    now = state.started_at_ms
    while now - state.started_at_ms < VOICE_CALIBRATION_MS:
        state, should_stop = tick_vad(state, now, noise_rms, noise_peak)
        assert not should_stop
        now += 50
    state, should_stop = tick_vad(state, now, noise_rms, noise_peak)
    assert not should_stop
    assert state.calibrated
    return state, now


def test_vad_ignores_constant_background_noise_after_speech():
    state = create_vad_state(0.0)
    state, now = _run_noise_calibration(state)

    # User speaks clearly above AC noise.
    for _ in range(8):
        now += 80
        state, should_stop = tick_vad(state, now, 0.18, 0.35)
        assert not should_stop
    assert state.has_speech

    # Back to AC-only levels should end the utterance.
    now += 1300
    state, should_stop = tick_vad(state, now, 0.03, 0.04)
    assert should_stop


def test_vad_does_not_stop_before_speech():
    state = create_vad_state(0.0)
    state, now = _run_noise_calibration(state, noise_rms=0.02, noise_peak=0.03)

    now += 2000
    state, should_stop = tick_vad(state, now, 0.02, 0.03)
    assert not should_stop
    assert not state.has_speech


def test_vad_stops_on_no_speech_timeout():
    state = create_vad_state(0.0)
    state, now = _run_noise_calibration(state, noise_rms=0.02, noise_peak=0.03)

    now += 5000
    state, should_stop = tick_vad(
        state,
        now,
        0.02,
        0.03,
        no_speech_timeout_ms=4000,
    )
    assert should_stop
    assert not state.has_speech


def test_clamp_follow_up_listen_seconds():
    from lib.voice_vad import (
        VOICE_FOLLOW_UP_LISTEN_SECONDS_MAX,
        VOICE_FOLLOW_UP_LISTEN_SECONDS_MIN,
        clamp_follow_up_listen_seconds,
    )

    assert clamp_follow_up_listen_seconds(1) == VOICE_FOLLOW_UP_LISTEN_SECONDS_MIN
    assert clamp_follow_up_listen_seconds(99) == VOICE_FOLLOW_UP_LISTEN_SECONDS_MAX
    assert clamp_follow_up_listen_seconds(10) == 10
