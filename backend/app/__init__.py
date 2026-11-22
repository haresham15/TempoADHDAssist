"""
Tempo v2.0 Application Package
Compatibility patch for Starlette 1.10+ router lifecycle arguments and middleware attributes.
"""

import starlette.routing
import starlette.applications

_orig_router_init = starlette.routing.Router.__init__

def _patched_router_init(self, *args, **kwargs):
    kwargs.pop("on_startup", None)
    kwargs.pop("on_shutdown", None)
    self.on_startup = []
    self.on_shutdown = []
    return _orig_router_init(self, *args, **kwargs)

starlette.routing.Router.__init__ = _patched_router_init
starlette.applications.Starlette.max_body_size = None
