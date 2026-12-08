'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, X } from 'lucide-react';
import { useConsole } from '@/components/console-provider';
import { apiRequest } from '@/lib/api-client';
import type { AuthLoginResponse } from '@/lib/schemas/auth';

export function AuthModals() {
  const {
    loginModalOpen,
    closeLoginModal,
    logoutModalOpen,
    closeLogoutModal,
    refreshAll,
    notify,
  } = useConsole();

  const loginDialogRef = useRef<HTMLDialogElement>(null);
  const logoutDialogRef = useRef<HTMLDialogElement>(null);

  const [loginSession, setLoginSession] = useState<AuthLoginResponse | null>(
    null,
  );
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [authCodeInput, setAuthCodeInput] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [logoutSubmitting, setLogoutSubmitting] = useState(false);

  const startLoginFlow = useCallback(async () => {
    setLoginLoading(true);
    setLoginError(null);
    setAuthCodeInput('');
    setLoginSession(null);

    try {
      const res = await apiRequest<AuthLoginResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ action: 'start' }),
      });
      setLoginSession(res);

      if (res.state === 'already_authenticated') {
        closeLoginModal();
        await refreshAll();
        notify({ type: 'success', message: res.message });
      }
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : '启动 Google OAuth 登录失败',
      );
    } finally {
      setLoginLoading(false);
    }
  }, [closeLoginModal, notify, refreshAll]);

  useEffect(() => {
    const dialog = loginDialogRef.current;
    if (!dialog) return;

    if (loginModalOpen && !dialog.open) {
      dialog.showModal();
      void startLoginFlow();
    } else if (!loginModalOpen && dialog.open) {
      dialog.close();
    }
  }, [loginModalOpen, startLoginFlow]);

  useEffect(() => {
    const dialog = logoutDialogRef.current;
    if (!dialog) return;

    if (logoutModalOpen && !dialog.open) {
      dialog.showModal();
    } else if (!logoutModalOpen && dialog.open) {
      dialog.close();
    }
  }, [logoutModalOpen]);

  useEffect(() => {
    if (!loginModalOpen || !loginSession?.expiresAt) {
      setSecondsLeft(null);
      return;
    }

    const updateRemaining = () => {
      const diff = Math.max(
        0,
        Math.floor(
          (new Date(loginSession.expiresAt!).getTime() - Date.now()) / 1000,
        ),
      );
      setSecondsLeft(diff);
    };

    updateRemaining();
    const timer = setInterval(updateRemaining, 1000);
    return () => clearInterval(timer);
  }, [loginModalOpen, loginSession?.expiresAt]);

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginSession?.loginId) return;

    setLoginSubmitting(true);
    setLoginError(null);

    try {
      const res = await apiRequest<AuthLoginResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          action: 'submit',
          loginId: loginSession.loginId,
          code: authCodeInput.trim(),
        }),
      });
      setAuthCodeInput('');
      setLoginSession(null);
      closeLoginModal();
      await refreshAll();
      notify({ type: 'success', message: res.message });
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : '授权码校验失败，请重试',
      );
    } finally {
      setLoginSubmitting(false);
    }
  };

  const handleCancelLogin = async () => {
    const activeId = loginSession?.loginId;
    setLoginSession(null);
    setAuthCodeInput('');
    setLoginError(null);
    closeLoginModal();

    if (activeId) {
      await apiRequest<AuthLoginResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ action: 'cancel', loginId: activeId }),
      }).catch(() => undefined);
    }
  };

  const handleConfirmLogout = async () => {
    setLogoutSubmitting(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ confirm: true }),
      });
      closeLogoutModal();
      await refreshAll();
      notify({ type: 'success', message: res.message });
    } catch (err) {
      notify({
        type: 'error',
        message: err instanceof Error ? err.message : '退出登录失败',
      });
    } finally {
      setLogoutSubmitting(false);
    }
  };

  return (
    <>
      <dialog
        ref={loginDialogRef}
        aria-labelledby="oauth-login-title"
        onClose={() => {
          if (loginDialogRef.current) loginDialogRef.current.returnValue = '';
          if (loginModalOpen) {
            void handleCancelLogin();
          }
        }}
        className="m-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h1 id="oauth-login-title" className="text-base font-semibold">
            Google Colab OAuth 登录授权
          </h1>
          <button
            type="button"
            onClick={() => void handleCancelLogin()}
            aria-label="取消登录"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          {loginLoading && (
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>
                正在启动 <code className="font-mono text-xs">colab</code> 授权流程并获取 Google 登录链接…
              </span>
            </div>
          )}

          {loginError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {loginError}
            </div>
          )}

          {loginSession?.state === 'awaiting_code' && loginSession.authUrl && (
            <form onSubmit={handleSubmitCode} className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                <p className="font-medium text-slate-900">
                  第 1 步：前往 Google 授权页完成登录并复制授权码
                </p>
                <p className="mt-1 text-slate-600">{loginSession.message}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    href={loginSession.authUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>打开 Google 授权页面</span>
                  </a>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard
                        .writeText(loginSession.authUrl!)
                        .catch(() => undefined);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 1500);
                    }}
                    className="btn-press inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {copiedUrl ? (
                      <>
                        <Check key="check" className="copy-icon-pop h-3.5 w-3.5 text-emerald-600" />
                        <span>已复制链接</span>
                      </>
                    ) : (
                      <>
                        <Copy key="copy" className="copy-icon-pop h-3.5 w-3.5" />
                        <span>复制授权链接</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="oauth-code-input"
                    className="font-medium text-slate-800"
                  >
                    第 2 步：粘贴 Google 返回的授权码
                  </label>
                  {secondsLeft !== null && (
                    <span className="tabular-nums text-slate-500">
                      剩余有效时间：{Math.floor(secondsLeft / 60)}:
                      {String(secondsLeft % 60).padStart(2, '0')}
                    </span>
                  )}
                </div>
                <input
                  id="oauth-code-input"
                  type="text"
                  required
                  autoFocus
                  value={authCodeInput}
                  onChange={(e) => setAuthCodeInput(e.target.value)}
                  placeholder="4/0A..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCancelLogin()}
                  className="btn-press whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={loginSubmitting || !authCodeInput.trim()}
                  className="btn-press whitespace-nowrap rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {loginSubmitting ? '验证交换中…' : '提交授权码并完成登录'}
                </button>
              </div>
            </form>
          )}

          {!loginLoading && !loginSession && (
            <div className="flex items-center justify-between border-t border-slate-100 pt-3">
              <div className="text-xs text-slate-500">
                也可在终端运行：
                <code className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                  colab usage
                </code>
              </div>
              <button
                type="button"
                onClick={() => void startLoginFlow()}
                className="btn-press whitespace-nowrap rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                重试获取链接
              </button>
            </div>
          )}
        </div>
      </dialog>

      <dialog
        ref={logoutDialogRef}
        aria-labelledby="logout-confirm-title"
        onClose={() => {
          if (logoutDialogRef.current) logoutDialogRef.current.returnValue = '';
          closeLogoutModal();
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
      >
        <div className="p-6">
          <h1 id="logout-confirm-title" className="text-base font-semibold">
            确认退出 Google Colab 登录？
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            此操作将调用{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-800">
              colab logout
            </code>{' '}
            清除本地钥匙串中的 OAuth2 令牌与代理缓存；不会停止您当前已在云端运行的 Colab 实例，也不会影响共享的{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-800">
              gcloud
            </code>{' '}
            授权。
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={closeLogoutModal}
              disabled={logoutSubmitting}
              className="btn-press whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirmLogout}
              disabled={logoutSubmitting}
              className="btn-press whitespace-nowrap rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {logoutSubmitting ? '退出中…' : '确认退出登录'}
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
