# Remote Claude Code Setup & Daily Launch Guide

Connect to Claude Code running on your work Mac from your personal Windows laptop and iPhone (Termius) without admin privileges, built-in Remote Login, or Claude Remote Control.

---

## Part 1: One-Time Setup

### 1. Work Mac Setup
1. **Install and connect Tailscale:**
   * Download **Tailscale** on your Mac, sign in, and ensure it is connected.
   * Note your Mac's **Tailscale IP** (`100.x.y.z`) from the Tailscale menu bar icon.
2. **Find your Mac username:**
   * Open Terminal and run:
     ```bash
     whoami
     ```
   * Save this exact output (including capitalization) as `<MAC_USERNAME>`.
3. **Install `tmux`:**
   ```bash
   brew install tmux
   ```
4. **Create a user-space SSH server on port `2222`:**
   ```bash
   mkdir -p ~/.ssh_local
   ssh-keygen -t ed25519 -f ~/.ssh_local/ssh_host_ed25519_key -N ""
   cat << 'EOF' > ~/.ssh_local/sshd_config
   Port 2222
   HostKey ~/.ssh_local/ssh_host_ed25519_key
   AuthorizedKeysFile ~/.ssh/authorized_keys
   PasswordAuthentication no
   ChallengeResponseAuthentication no
   UsePAM no
   Subsystem sftp /usr/libexec/sftp-server
   EOF
   ```
5. **Prepare the authorized keys file:**
   ```bash
   mkdir -p ~/.ssh
   touch ~/.ssh/authorized_keys
   chmod 700 ~/.ssh
   chmod 600 ~/.ssh/authorized_keys
   ```

---

### 2. Personal Windows Laptop Setup
1. **Install and connect Tailscale:**
   * Install **Tailscale** on Windows and sign in with the **exact same account** used on your Mac.
2. **Generate an SSH key:**
   * Open **PowerShell** and run (press **Enter** 3 times for defaults):
     ```powershell
     ssh-keygen -t ed25519 -C "windows-laptop"
     ```
3. **Copy your Windows public key:**
   ```powershell
   Get-Content ~/.ssh/id_ed25519.pub | Set-Clipboard
   ```
   * Send this pasted line (starts with `ssh-ed25519`) to your Mac (via Slack, email, or Taildrop).

---

### 3. Personal iPhone Setup (Termius)
1. **Install and connect Tailscale:**
   * Install **Tailscale** from the App Store, sign in with the **exact same account**, toggle it **Active**, and tap **Allow** on the iOS VPN prompt.
2. **Generate an SSH key in Termius:**
   * Install **Termius** from the App Store and open it (tap **Continue without account** if prompted).
   * Go to **Keychain** (or top-left profile icon > **Keychain**) > tap **`+`** > **Generate Key**.
   * Set **Label** to `iPhone`, set **Key Type** to **ED25519**, and tap **Save**.
3. **Copy your iPhone public key:**
   * Tap the `iPhone` key > **Edit** (or `...`) > **Copy** the **Public Key** string.
   * Send this pasted line (starts with `ssh-ed25519`) to your Mac.

---

### 4. Link Devices & Finish Configuration
1. **Add both public keys to your Mac:**
   * In your Mac Terminal, paste each key inside the single quotes and run:
     ```bash
     echo 'PASTE_WINDOWS_PUBLIC_KEY_HERE' >> ~/.ssh/authorized_keys
     echo 'PASTE_IPHONE_PUBLIC_KEY_HERE' >> ~/.ssh/authorized_keys
     ```
2. **Start the SSH server on your Mac:**
   ```bash
   /usr/sbin/sshd -f ~/.ssh_local/sshd_config
   ```
   * Verify it is listening:
     ```bash
     lsof -i :2222 -P
     ```
3. **Save your Mac Host in Termius (iPhone):**
   * Open **Termius** > **Hosts** > **`+`** > **New Host**:
     * **Alias:** `Work Mac`
     * **Hostname:** `<MAC_TAILSCALE_IP>` *(only `100.x.y.z` — do not include `:2222`)*
     * **Port:** `2222`
     * **Username:** `<MAC_USERNAME>`
     * **Password:** *(leave blank)*
     * **Key:** Select `iPhone`
     * **Startup Snippet:** `tmux attach -t claude || tmux new -s claude`
   * Tap **Save**.

---

## Part 2: Daily Startup & Launch (Next Time Devices Restart)

Follow these steps whenever you reboot your devices or start a new workday.

### 1. On Your Work Mac
1. **Verify Tailscale is connected** in the top menu bar.
2. **Start the background SSH server** in Terminal (if already running, this safely does nothing):
   ```bash
   /usr/sbin/sshd -f ~/.ssh_local/sshd_config
   ```
3. **Prevent your Mac from sleeping** when you walk away (leave plugged in with lid open):
   ```bash
   caffeinate -dims
   ```
4. **Launch Claude Code inside `tmux` (in VS Code or Terminal):**
   * Open a terminal in your project directory and run:
     ```bash
     tmux new -s claude
     claude
     ```

### 2. Connect from Windows
1. Ensure **Tailscale** is connected.
2. Open **PowerShell** or **Windows Terminal** and run:
   ```powershell
   ssh -p 2222 <MAC_USERNAME>@<MAC_TAILSCALE_IP> -t "tmux attach -t claude || tmux new -s claude"
   ```
   *(Type `yes` if prompted on first connection.)*

### 3. Connect from iPhone (Termius)
1. Open **Tailscale** and toggle it **Active**.
2. Open **Termius** and tap **Work Mac**.
   *(Tap **Continue** if prompted on first connection. Termius automatically attaches to your live Claude Code session.)*