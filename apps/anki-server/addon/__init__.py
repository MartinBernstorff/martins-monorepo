"""Server add-on: makes desktop Anki run unattended in the Anki server container.

Each behaviour is its own module in this package with a `setup()` function, which is called
once when Anki loads add-ons (before the profile opens). New behaviours are added as new
modules; nothing here needs to change.
"""

import importlib
import pkgutil

for _module_info in sorted(pkgutil.iter_modules(__path__), key=lambda m: m.name):
    _module = importlib.import_module(f"{__name__}.{_module_info.name}")
    _setup = getattr(_module, "setup", None)
    if callable(_setup):
        _setup()
