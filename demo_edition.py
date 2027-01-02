from django.conf import settings

from .demo_reset import can_reset, reset_demo

ACTIONS = {"demo_reset": reset_demo}
ASSET = "demo.js"


def flags(request):
    return (
        {"canReset": can_reset(request)} if settings.DEMO_RESET else {"canReset": False}
    )
