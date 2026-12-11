---
orphan: true
---

# InkBeam Manual

% Root of the PDF manual: each heading below becomes a part of the book, each page a
% chapter. Used only by LaTeX builds (conf.py); the website starts at index.md. Keep the
% page lists in step with the toctrees of index.md.

## Getting started

```{toctree}
:maxdepth: 2

introduction
installation
quickstart
```

## User guide

```{toctree}
:maxdepth: 2

user-guide/interface
user-guide/presenting
user-guide/annotating
user-guide/pointers
user-guide/notes
user-guide/videos
user-guide/saving-and-export
user-guide/settings
user-guide/keyboard-shortcuts
```

## Reference

```{toctree}
:maxdepth: 2

reference/annotation-file
reference/beamer-tips
troubleshooting
changelog
```

## Development

```{toctree}
:maxdepth: 2

developer/architecture
developer/building
developer/testing
developer/releasing
developer/documentation
```
