import React, { useState, useEffect } from 'react';
import { useAuth } from '../../hooks/useAuth.jsx';
import { authService } from '../../services/auth.service.js';
import { getAuthErrorMessage } from '../../utils/auth-errors.js';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import Alert from '../../components/ui/Alert.jsx';
import {
  getUserDailyNewLimit,
  updateDailyNewLimit,
  getUserWeeklyNewSettings,
  updateUserWeeklyNewSettings,
  DEFAULT_DAILY_NEW_LIMIT,
  DAILY_NEW_LIMIT_MAX,
  WEEKLY_NEW_MAX,
  getWeekdayLabel,
} from '../../services/learning.service.js';

export default function Profile() {
  const { user, profile } = useAuth();
  const [username, setUsername] = useState(profile?.username || '');
  const [dailyNewLimit, setDailyNewLimit] = useState(String(DEFAULT_DAILY_NEW_LIMIT));
  const [dailyGoal, setDailyGoal] = useState(20); // users.daily_goal (mục tiêu hôm nay)
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Cài đặt "Từ mới mỗi tuần"
  const [weeklyEnabled, setWeeklyEnabled] = useState(false);
  const [weeklyWeekday, setWeeklyWeekday] = useState(1); // 1 = Thứ 2
  const [weeklyMode, setWeeklyMode] = useState('by_word'); // 'by_set' | 'by_word'
  const [weeklyQuantity, setWeeklyQuantity] = useState(String(DEFAULT_DAILY_NEW_LIMIT));
  const [savingWeekly, setSavingWeekly] = useState(false);

  const displayName = profile?.username || user?.email?.split('@')[0] || 'Người dùng';

  // Load đầy đủ hồ sơ (gồm daily_goal) từ bảng users + hạn mức daily hiện có.
  useEffect(() => {
    let mounted = true;
    if (user?.id) {
      authService.getProfile(user.id).then(({ data, error }) => {
        if (!mounted || error || !data) return;
        setUsername((prev) => prev || data.username || '');
        setDailyGoal(Number(data.daily_goal) || 20);
      });
      getUserDailyNewLimit(user.id).then(({ value, error }) => {
        if (!mounted) return;
        if (error) {
          setError(getAuthErrorMessage(error));
          return;
        }
        setDailyNewLimit(String(value));
      });
      getUserWeeklyNewSettings(user.id).then(({ data, error: weeklyError }) => {
        if (!mounted) return;
        if (weeklyError) {
          setError(getAuthErrorMessage(weeklyError));
          return;
        }
        if (data) {
          setWeeklyEnabled(!!data.enabled);
          setWeeklyWeekday(data.weekday ?? 1);
          setWeeklyMode(data.mode ?? 'by_word');
          setWeeklyQuantity(String(data.quantity ?? DEFAULT_DAILY_NEW_LIMIT));
        }
      });
    }
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!user) return;
    if (!username.trim()) {
      setError('Vui lòng nhập tên người dùng.');
      return;
    }
    const newWordLimit = dailyNewLimit.trim() === '' ? NaN : Number(dailyNewLimit);
    if (
      !Number.isInteger(newWordLimit) ||
      newWordLimit < 0 ||
      newWordLimit > DAILY_NEW_LIMIT_MAX
    ) {
      setError(`Số lượng từ mới phải là số nguyên từ 0 đến ${DAILY_NEW_LIMIT_MAX}.`);
      return;
    }

    // Validate cài đặt "Từ mới mỗi tuần" (nếu bật).
    const weeklySettings = {
      enabled: weeklyEnabled,
      weekday: weeklyEnabled ? weeklyWeekday : null,
      mode: weeklyEnabled ? weeklyMode : null,
      quantity: weeklyEnabled ? (weeklyQuantity.trim() === '' ? NaN : Number(weeklyQuantity)) : null,
    };
    if (weeklyEnabled) {
      const q = weeklySettings.quantity;
      if (!Number.isInteger(q) || q < 0 || q > WEEKLY_NEW_MAX) {
        setError(`Số lượng từ mới mỗi tuần phải là số nguyên từ 0 đến ${WEEKLY_NEW_MAX}.`);
        return;
      }
    }

    setSaving(true);
    setSavingWeekly(true);
    const { error } = await updateDailyNewLimit(user.id, newWordLimit);
    if (!error && Number.isFinite(dailyGoal) && dailyGoal > 0) {
      // Lưu mục tiêu hôm nay (users.daily_goal) — RLS cho phép user tự cập nhật.
      const profRes = await authService.updateProfile(user.id, {
        daily_goal: Math.max(1, Math.min(100, Math.round(dailyGoal))),
      });
      if (profRes?.error) {
        setSaving(false);
        setSavingWeekly(false);
        setError(getAuthErrorMessage(profRes.error));
        return;
      }
    }

    // Lưu cài đặt "Từ mới mỗi tuần".
    const { error: weeklyError } = await updateUserWeeklyNewSettings(user.id, weeklySettings);
    setSaving(false);
    setSavingWeekly(false);

    if (error) {
      setError(getAuthErrorMessage(error));
    } else if (weeklyError) {
      setError(getAuthErrorMessage(weeklyError));
    } else {
      setMessage('Đã cập nhật hồ sơ thành công.');
      setUsername(username.trim());
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-zinc-900">Hồ sơ</h1>
        <p className="mt-1 text-sm text-zinc-500">Quản lý thông tin tài khoản cá nhân.</p>
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white p-6">
        <div className="mb-6 flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-100 text-2xl font-bold text-indigo-700">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div>
            <p className="text-lg font-semibold text-zinc-900">{displayName}</p>
            <p className="text-sm text-zinc-500">{user?.email}</p>
          </div>
        </div>

        {error && <Alert type="error" message={error} className="mb-4" />}
        {message && <Alert type="success" message={message} className="mb-4" />}

        <form onSubmit={handleSave} className="space-y-4">
          <Input
            label="Tên người dùng"
            name="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Tên hiển thị"
          />
          <Input
            label="Số lượng từ mới mỗi ngày"
            name="dailyNewLimit"
            type="number"
            min="0"
            max={DAILY_NEW_LIMIT_MAX}
            step="1"
            value={dailyNewLimit}
            onChange={(e) => setDailyNewLimit(e.target.value)}
            hint={`Nhập số nguyên từ 0 đến ${DAILY_NEW_LIMIT_MAX}. Nhập 0 nếu chỉ muốn ôn tập.`}
          />

          {/* --- Từ mới mỗi tuần --- */}
          <div className="pt-4 border-t border-zinc-100">
            <div className="flex items-center gap-3 mb-3">
              <input
                id="weekly-new-toggle"
                type="checkbox"
                className="rounded bg-zinc-100 border-zinc-300 text-brand-primary focus:ring-0"
                checked={weeklyEnabled}
                onChange={(e) => setWeeklyEnabled(e.target.checked)}
              />
              <label htmlFor="weekly-new-toggle" className="text-sm font-medium text-zinc-700 cursor-pointer">
                Bật từ mới mỗi tuần
              </label>
            </div>

            {weeklyEnabled && (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-zinc-700">Chọn thứ xuất hiện từ mới</label>
                <select
                  value={String(weeklyWeekday)}
                  onChange={(e) => setWeeklyWeekday(Number(e.target.value))}
                  className="w-full rounded-xl py-2.5 px-3 border border-zinc-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary"
                >
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                    <option key={d} value={d}>
                      {getWeekdayLabel(d)}
                    </option>
                  ))}
                </select>

                <label className="block text-sm font-medium text-zinc-700">Chọn kiểu từ mới muốn xuất hiện</label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 p-3 rounded-xl border border-zinc-300 cursor-pointer">
                    <input
                      type="radio"
                      name="weekly-mode"
                      value="by_set"
                      checked={weeklyMode === 'by_set'}
                      onChange={() => setWeeklyMode('by_set')}
                      className="rounded bg-zinc-100 border-zinc-300 text-brand-primary focus:ring-0"
                    />
                    Theo bộ
                  </label>
                  <label className="flex items-center gap-2 p-3 rounded-xl border border-zinc-300 cursor-pointer">
                    <input
                      type="radio"
                      name="weekly-mode"
                      value="by_word"
                      checked={weeklyMode === 'by_word'}
                      onChange={() => setWeeklyMode('by_word')}
                      className="rounded bg-zinc-100 border-zinc-300 text-brand-primary focus:ring-0"
                    />
                    Theo từ
                  </label>
                </div>

                {weeklyMode === 'by_word' && (
                  <>
                    <label className="block text-sm font-medium text-zinc-700">
                      Số lượng từ mới muốn xuất hiện trong ngày đó
                    </label>
                    <Input
                      label=""
                      name="weeklyQuantity"
                      type="number"
                      min="0"
                      max={WEEKLY_NEW_MAX}
                      step="1"
                      value={weeklyQuantity}
                      onChange={(e) => setWeeklyQuantity(e.target.value)}
                      hint={`Nhập số nguyên từ 0 đến ${WEEKLY_NEW_MAX}. Lấy tối đa N từ mới, bất kỳ bộ nào.`}
                    />
                  </>
                )}
                {weeklyMode === 'by_set' && (
                  <p className="text-xs text-zinc-500 mb-3">
                    Chế độ 'Theo bộ': tự động lấy 1 BỘ TIẾP THEO từ bộ bạn đang học (theo thứ tự ưu tiên học). Không cần nhập số.
                  </p>
                )}
                <p className="text-xs text-zinc-500">
                  Từ mới sẽ xuất hiện trong giới hạn từ mới mỗi ngày đã cài (tối đa {DAILY_NEW_LIMIT_MAX}).
                </p>
              </div>
            )}
          </div>

          <label className="block text-sm font-medium text-zinc-700 mb-1">
            Mục tiêu hôm nay (daily goal)
          </label>
          <input
            type="number"
            min="1"
            max="100"
            className="w-full rounded-xl py-2.5 px-3 border border-zinc-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-primary focus:border-brand-primary"
            value={dailyGoal}
            onChange={(e) => setDailyGoal(Number(e.target.value))}
          />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button type="submit" loading={saving}>
              {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
