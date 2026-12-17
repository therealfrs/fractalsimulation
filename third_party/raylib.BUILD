load("@rules_cc//cc:defs.bzl", "cc_library")

cc_library(
    name = "raylib",
    srcs = [
        "src/raudio.c",
        "src/rcore.c",
        "src/rglfw.c",
        "src/rmodels.c",
        "src/rshapes.c",
        "src/rtext.c",
        "src/rtextures.c",
        "src/utils.c",
    ] + glob(
        [
            "src/*.h",
            "src/external/**/*.h",
        ],
        exclude = [
            "src/raylib.h",
            "src/raymath.h",
            "src/rcamera.h",
            "src/rlgl.h",
        ],
    ),
    hdrs = [
        "src/raylib.h",
        "src/raymath.h",
        "src/rcamera.h",
        "src/rlgl.h",
    ],
    conlyopts = ["-std=c99"],
    copts = [
        "-D_GNU_SOURCE",
        "-D_DEFAULT_SOURCE",
        "-DPLATFORM_DESKTOP_GLFW",
        "-DGRAPHICS_API_OPENGL_33",
        "-fno-strict-aliasing",
        "-w",
    ] + select({
        "@platforms//os:linux": ["-D_GLFW_X11"],
        "//conditions:default": [],
    }),
    includes = [
        "src",
        "src/external/glfw/include",
    ],
    linkopts = select({
        "@platforms//os:linux": [
            "-lGL",
            "-lX11",
            "-lm",
            "-lpthread",
            "-ldl",
            "-lrt",
        ],
        "//conditions:default": [],
    }),
    textual_hdrs = glob([
        "src/platforms/*.c",
        "src/external/**/*.c",
    ]),
    visibility = ["//visibility:public"],
)
