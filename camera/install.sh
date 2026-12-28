#!/bin/sh
# SPDX-License-Identifier: Apache-2.0
# On the Raspberry Pi, as the user who will run it:  sh install.sh
set -eu
[ "$(id -u)" != 0 ] || { echo "as an ordinary user, not root"; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
sudo apt-get update -q
sudo apt-get install -y -q --no-install-recommends python3-picamera2 python3-numpy python3-pil python3-av python3-gpiozero python3-lgpio ffmpeg
sudo tee /etc/systemd/system/reefcam.service >/dev/null <<U
[Unit]
Description=Reef camera
After=network-online.target time-sync.target
Wants=network-online.target
[Service]
User=$(id -un)
WorkingDirectory=$here
ExecStart=/usr/bin/python3 -m reefcam run $HOME/reefcam-data
Restart=always
RestartSec=10
Nice=5
[Install]
WantedBy=multi-user.target
U
sudo systemctl daemon-reload
sudo systemctl enable reefcam
sudo systemctl restart reefcam
echo "Page: http://$(hostname).local:8080  any user name, password: $(cd "$here" && python3 -m reefcam password "$HOME/reefcam-data")"
