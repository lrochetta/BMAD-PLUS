---
name: pack-backup
description: >
  Universal backup manager: creates timestamped ZIP backups of the project with smart
  exclusions (node_modules, .git, build caches), lists, restores and rotates them. Use when
  the user says /backup or asks to back up the project, take a snapshot before a risky change,
  restore a backup or clean old backups, including "sauvegarde le projet", "fais un backup"
  and "restaure la sauvegarde".
---

# Backup pack

Read [backup-agent.md](backup-agent.md) and follow it: it detects the operating system,
creates the archive in `backups/` with the exclusions it lists, and handles listing,
restoring and rotating backups.

- Tell the user the archive name and size once the backup exists.
- Restoring extracts the chosen archive into a new `restore_<timestamp>/` folder; confirm
  the archive with the user before copying anything back over project files.
- Rotation deletes old archives: list what would be removed and ask before deleting.
