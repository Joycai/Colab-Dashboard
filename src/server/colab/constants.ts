import 'server-only';

export const COLAB_INSTALL_COMMANDS = {
  uv: 'uv tool install google-colab-cli',
  pip: 'pip install google-colab-cli',
  upgrade: 'colab update --install',
} as const;

export const COLAB_BILLING_SIGNUP_URL = 'https://colab.research.google.com/signup';
