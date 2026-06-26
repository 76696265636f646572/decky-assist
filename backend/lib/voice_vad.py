"""Adaptive voice-activity detection for auto-stop during capture."""

from __future__ import annotations

from dataclasses import dataclass

DEFAULT_SPEECH_RMS_THRESHOLD = 0.008
SPEECH_PEAK_THRESHOLD = 0.015

VOICE_CALIBRATION_MS = 450
DEFAULT_VOICE_SILENCE_MS = 1200
DEFAULT_VOICE_MIN_SPEECH_MS = 300
DEFAULT_VOICE_MAX_RECORDING_MS = 30_000
VOICE_FOLLOW_UP_LISTEN_SECONDS_MIN = 3
VOICE_FOLLOW_UP_LISTEN_SECONDS_MAX = DEFAULT_VOICE_MAX_RECORDING_MS // 1000
VOICE_FOLLOW_UP_LISTEN_SECONDS_DEFAULT = 10

NOISE_TRACK_ALPHA = 0.14
SPEECH_RMS_RATIO = 2.2
SPEECH_RMS_MARGIN = 0.01
SPEECH_END_RMS_RATIO = 0.4
SPEECH_END_PEAK_RATIO = 0.38


@dataclass
class VoiceVadState:
    started_at_ms: float
    last_speech_at_ms: float
    has_speech: bool = False
    first_speech_at_ms: float | None = None
    noise_floor_rms: float = 0.0
    noise_floor_peak: float = 0.0
    peak_speech_rms: float = 0.0
    peak_speech_peak: float = 0.0
    calibrated: bool = False


def create_vad_state(started_at_ms: float) -> VoiceVadState:
    return VoiceVadState(started_at_ms=started_at_ms, last_speech_at_ms=started_at_ms)


def _track_noise_floor(floor_rms: float, floor_peak: float, rms: float, peak: float) -> tuple[float, float]:
    if floor_rms == 0.0 and floor_peak == 0.0:
        return rms, peak
    return (
        floor_rms * (1 - NOISE_TRACK_ALPHA) + rms * NOISE_TRACK_ALPHA,
        floor_peak * (1 - NOISE_TRACK_ALPHA) + peak * NOISE_TRACK_ALPHA,
    )


def _speech_start_threshold(noise_floor_rms: float, noise_floor_peak: float) -> tuple[float, float]:
    rms = max(
        DEFAULT_SPEECH_RMS_THRESHOLD,
        noise_floor_rms * SPEECH_RMS_RATIO,
        noise_floor_rms + SPEECH_RMS_MARGIN,
    )
    peak = max(
        SPEECH_PEAK_THRESHOLD,
        noise_floor_peak * SPEECH_RMS_RATIO,
        noise_floor_peak + SPEECH_RMS_MARGIN,
    )
    return rms, peak


def evaluate_speaking(state: VoiceVadState, rms: float, peak: float) -> tuple[VoiceVadState, bool]:
    if not state.calibrated:
        noise_floor_rms, noise_floor_peak = _track_noise_floor(
            state.noise_floor_rms, state.noise_floor_peak, rms, peak
        )
        return (
            VoiceVadState(
                started_at_ms=state.started_at_ms,
                last_speech_at_ms=state.last_speech_at_ms,
                has_speech=state.has_speech,
                first_speech_at_ms=state.first_speech_at_ms,
                noise_floor_rms=noise_floor_rms,
                noise_floor_peak=noise_floor_peak,
                peak_speech_rms=state.peak_speech_rms,
                peak_speech_peak=state.peak_speech_peak,
                calibrated=state.calibrated,
            ),
            False,
        )

    if not state.has_speech:
        noise_floor_rms, noise_floor_peak = _track_noise_floor(
            state.noise_floor_rms, state.noise_floor_peak, rms, peak
        )
        start_rms, start_peak = _speech_start_threshold(noise_floor_rms, noise_floor_peak)
        speaking = rms >= start_rms or peak >= start_peak
        return (
            VoiceVadState(
                started_at_ms=state.started_at_ms,
                last_speech_at_ms=state.last_speech_at_ms,
                has_speech=state.has_speech,
                first_speech_at_ms=state.first_speech_at_ms,
                noise_floor_rms=noise_floor_rms,
                noise_floor_peak=noise_floor_peak,
                peak_speech_rms=state.peak_speech_rms,
                peak_speech_peak=state.peak_speech_peak,
                calibrated=state.calibrated,
            ),
            speaking,
        )

    peak_speech_rms = max(state.peak_speech_rms, rms)
    peak_speech_peak = max(state.peak_speech_peak, peak)
    end_rms = max(state.noise_floor_rms + SPEECH_RMS_MARGIN * 0.5, peak_speech_rms * SPEECH_END_RMS_RATIO)
    end_peak = max(
        state.noise_floor_peak + SPEECH_RMS_MARGIN * 0.5,
        peak_speech_peak * SPEECH_END_PEAK_RATIO,
    )
    speaking = rms >= end_rms or peak >= end_peak
    return (
        VoiceVadState(
            started_at_ms=state.started_at_ms,
            last_speech_at_ms=state.last_speech_at_ms,
            has_speech=state.has_speech,
            first_speech_at_ms=state.first_speech_at_ms,
            noise_floor_rms=state.noise_floor_rms,
            noise_floor_peak=state.noise_floor_peak,
            peak_speech_rms=peak_speech_rms,
            peak_speech_peak=peak_speech_peak,
            calibrated=state.calibrated,
        ),
        speaking,
    )


def tick_vad(
    state: VoiceVadState,
    now_ms: float,
    rms: float,
    peak: float,
    *,
    silence_ms: int = DEFAULT_VOICE_SILENCE_MS,
    min_speech_ms: int = DEFAULT_VOICE_MIN_SPEECH_MS,
    max_recording_ms: int = DEFAULT_VOICE_MAX_RECORDING_MS,
    calibration_ms: int = VOICE_CALIBRATION_MS,
    no_speech_timeout_ms: int | None = None,
) -> tuple[VoiceVadState, bool]:
    if now_ms - state.started_at_ms >= max_recording_ms:
        return state, True

    next_state = state
    if not next_state.calibrated and now_ms - next_state.started_at_ms >= calibration_ms:
        next_state = VoiceVadState(
            started_at_ms=next_state.started_at_ms,
            last_speech_at_ms=next_state.last_speech_at_ms,
            has_speech=next_state.has_speech,
            first_speech_at_ms=next_state.first_speech_at_ms,
            noise_floor_rms=next_state.noise_floor_rms,
            noise_floor_peak=next_state.noise_floor_peak,
            peak_speech_rms=next_state.peak_speech_rms,
            peak_speech_peak=next_state.peak_speech_peak,
            calibrated=True,
        )

    evaluated, speaking = evaluate_speaking(next_state, rms, peak)
    if speaking:
        first_speech_at_ms = evaluated.first_speech_at_ms if evaluated.first_speech_at_ms is not None else now_ms
        return (
            VoiceVadState(
                started_at_ms=evaluated.started_at_ms,
                last_speech_at_ms=now_ms,
                has_speech=True,
                first_speech_at_ms=first_speech_at_ms,
                noise_floor_rms=evaluated.noise_floor_rms,
                noise_floor_peak=evaluated.noise_floor_peak,
                peak_speech_rms=evaluated.peak_speech_rms,
                peak_speech_peak=evaluated.peak_speech_peak,
                calibrated=evaluated.calibrated,
            ),
            False,
        )

    if (
        evaluated.has_speech
        and evaluated.first_speech_at_ms is not None
        and now_ms - evaluated.last_speech_at_ms >= silence_ms
        and now_ms - evaluated.first_speech_at_ms >= min_speech_ms
    ):
        return evaluated, True

    if (
        no_speech_timeout_ms is not None
        and evaluated.calibrated
        and not evaluated.has_speech
        and now_ms - evaluated.started_at_ms >= no_speech_timeout_ms
    ):
        return evaluated, True

    return evaluated, False


def clamp_follow_up_listen_seconds(seconds: int) -> int:
    return max(
        VOICE_FOLLOW_UP_LISTEN_SECONDS_MIN,
        min(int(seconds), VOICE_FOLLOW_UP_LISTEN_SECONDS_MAX),
    )
