#!/bin/zsh -f
cd -- "${0:A:h}" || exit 1
exec /usr/bin/python3 -B supabase_transfer.py --send
