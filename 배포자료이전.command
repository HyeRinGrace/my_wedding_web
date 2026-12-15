#!/bin/zsh -f
cd -- "${0:A:h}" || exit 1
exec /usr/bin/python3 -B transfer.py --send
