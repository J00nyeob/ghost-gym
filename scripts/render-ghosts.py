import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

OUT_DIR = "/Users/joonyeob/.gemini/antigravity/scratch/ghost-gym/public/images"
BLEND_PATH = "/Users/joonyeob/.gemini/antigravity/scratch/ghost-gym/blender/ghost_master.blend"
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.dirname(BLEND_PATH), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def configure_render(samples=64, res=900):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"

    # Apple Silicon Metal GPU auto-enable (fallback CPU safely)
    use_gpu = False
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        for dev in prefs.devices:
            if dev.type == "METAL":
                dev.use = True
                use_gpu = True
        if use_gpu:
            scene.cycles.device = "GPU"
        else:
            scene.cycles.device = "CPU"
        print(f"[GhostRender] Cycles device: {scene.cycles.device}", flush=True)
    except Exception as e:
        print("Metal GPU init fallback to CPU:", e, flush=True)
        scene.cycles.device = "CPU"

    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.03
    scene.cycles.use_denoising = True
    try:
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    except Exception:
        pass
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 4
    scene.cycles.sample_clamp_direct = 8.0
    scene.cycles.sample_clamp_indirect = 2.5

    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    # Color management: AgX for crisp Apple/Toss highlights
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        try:
            scene.view_settings.view_transform = "AgX"
            scene.view_settings.look = "None"
        except Exception:
            scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.25

    # Subtle dark studio ambient world (hidden by film_transparent, reflects gently on glass)
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.04, 0.05, 0.08, 1.0)
        bg.inputs["Strength"].default_value = 0.55


def set_input(node, names, val):
    for n in names:
        if n in node.inputs:
            node.inputs[n].default_value = val
            return


def make_ghost_material(name, base_rgba, rim_rgb, transmission=0.35, alpha=0.92, rim_strength=1.35):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)

    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (120, 120)
    set_input(bsdf, ["Base Color"], base_rgba)
    set_input(bsdf, ["Roughness"], 0.18)
    set_input(bsdf, ["IOR"], 1.38)
    set_input(bsdf, ["Transmission Weight", "Transmission"], transmission)
    set_input(bsdf, ["Subsurface Weight", "Subsurface"], 0.42)
    set_input(bsdf, ["Subsurface Scale"], 0.18)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 0.85)
    set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.06)
    set_input(bsdf, ["Alpha"], alpha)

    # Layer Weight Fresnel -> glowing Apple/Toss rim emission
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.location = (-360, -180)
    lw.inputs["Blend"].default_value = 0.38

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-120, -180)
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp.color_ramp.elements[1].position = 0.92
    ramp.color_ramp.elements[1].color = (rim_rgb[0], rim_rgb[1], rim_rgb[2], 1.0)

    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
    set_input(bsdf, ["Emission Strength"], rim_strength)
    if "Emission Color" in bsdf.inputs:
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
    elif "Emission" in bsdf.inputs:
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Emission"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def make_solid_mat(name, rgba, roughness=0.35, metallic=0.0, coat=0.2, emission_rgb=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_input(bsdf, ["Base Color"], rgba)
    set_input(bsdf, ["Roughness"], roughness)
    set_input(bsdf, ["Metallic"], metallic)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
    if emission_rgb and emission_strength > 0:
        set_input(bsdf, ["Emission Color", "Emission"], (*emission_rgb, 1.0))
        set_input(bsdf, ["Emission Strength"], emission_strength)
    return mat


def make_water_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_input(bsdf, ["Base Color"], (0.68, 0.90, 1.0, 1.0))
    set_input(bsdf, ["Roughness"], 0.04)
    set_input(bsdf, ["IOR"], 1.33)
    set_input(bsdf, ["Transmission Weight", "Transmission"], 0.82)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_input(bsdf, ["Emission Color", "Emission"], (0.35, 0.78, 1.0, 1.0))
    set_input(bsdf, ["Emission Strength"], 0.35)
    return mat


def smooth_object(obj, subsurf_levels=2):
    bpy.context.view_layer.objects.active = obj
    for poly in obj.data.polygons:
        poly.use_smooth = True
    if subsurf_levels > 0:
        mod = obj.modifiers.new("Subsurf", "SUBSURF")
        mod.levels = subsurf_levels
        mod.render_levels = subsurf_levels


def create_ghost_body(name, mat, slump=0.0, skirt_flare=0.14, tail_wave=0.13, lean_y=0.0):
    """
    Smooth sculpted Apple/Toss ghost body built with revolution rings + scalloped floating hem.
    Height roughly z in [-0.95, 1.05], facing -Y (towards camera).
    """
    mesh = bpy.data.meshes.new(name)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)

    bm = bmesh.new()
    seg_u = 48
    seg_v = 28
    lobes = 6

    rings = []
    # Top pole
    top_z = 1.05 - slump * 0.14
    top_v = bm.verts.new((0.0, lean_y * 0.35, top_z))

    for iv in range(1, seg_v):
        t = iv / (seg_v - 1)  # 0 near top -> 1 at bottom hem
        if t < 0.42:
            # Plump dome head
            ang = (t / 0.42) * (math.pi * 0.5)
            r_base = 0.66 * math.sin(ang)
            z_base = 0.42 + (top_z - 0.42) * math.cos(ang)
        else:
            # Smooth torso flaring softly into floating wavy skirt
            s = (t - 0.42) / 0.58  # 0 -> 1
            r_base = 0.66 + skirt_flare * (s ** 1.35) + slump * 0.11 * s
            z_base = 0.42 - s * (1.28 - slump * 0.18)

        ring = []
        for iu in range(seg_u):
            theta = (iu / seg_u) * math.tau
            # Soft skirt waves only on lower 45%
            wave_mask = max(0.0, (t - 0.55) / 0.45) ** 1.6
            wave_z = math.cos(theta * lobes) * tail_wave * wave_mask
            wave_r = math.cos(theta * lobes) * 0.055 * wave_mask

            r = r_base + wave_r
            x = r * math.cos(theta)
            # Slight chubby front-back volume + forward lean when climbing
            y_offset = lean_y * (1.0 - t) * 0.38
            y = r * 0.94 * math.sin(theta) + y_offset
            z = z_base + wave_z
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    # Bottom closed cap slightly recessed upward for thick jelly volume
    bot_v = bm.verts.new((0.0, 0.0, -0.78 + slump * 0.12))

    # Connect top pole
    first_ring = rings[0]
    for iu in range(seg_u):
        bm.faces.new((top_v, first_ring[iu], first_ring[(iu + 1) % seg_u]))

    # Connect rings
    for ir in range(len(rings) - 1):
        r0 = rings[ir]
        r1 = rings[ir + 1]
        for iu in range(seg_u):
            iu_next = (iu + 1) % seg_u
            bm.faces.new((r0[iu], r1[iu], r1[iu_next], r0[iu_next]))

    # Connect bottom cap
    last_ring = rings[-1]
    for iu in range(seg_u):
        bm.faces.new((last_ring[(iu + 1) % seg_u], last_ring[iu], bot_v))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj.data.materials.append(mat)
    smooth_object(obj, 2)
    return obj


def create_arm(name, mat, loc, rot_deg, scale=(0.17, 0.16, 0.34)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=1.0, location=loc)
    arm = bpy.context.active_object
    arm.name = name
    arm.scale = scale
    arm.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    arm.data.materials.append(mat)
    smooth_object(arm, 2)
    return arm


def create_sweatband(main_mat, stripe_mat, z_pos=0.66, tilt_deg=0.0, lean_y=0.0, radius=0.625):
    group = []
    # Main athletic band (beveled cylinder ring)
    bpy.ops.mesh.primitive_torus_add(
        major_segments=56,
        minor_segments=20,
        major_radius=radius,
        minor_radius=0.088,
        location=(0.0, lean_y * 0.22, z_pos),
    )
    band = bpy.context.active_object
    band.name = "OBJ_Sweatband"
    band.scale = (1.0, 0.94, 1.35)
    band.rotation_euler = (math.radians(6), math.radians(tilt_deg), 0.0)
    band.data.materials.append(main_mat)
    smooth_object(band, 1)
    group.append(band)

    # Crisp center white athletic stripe sitting cleanly on outer band surface
    bpy.ops.mesh.primitive_torus_add(
        major_segments=64,
        minor_segments=16,
        major_radius=radius + 0.068,
        minor_radius=0.024,
        location=(0.0, lean_y * 0.22, z_pos),
    )
    stripe = bpy.context.active_object
    stripe.name = "OBJ_SweatbandStripe"
    stripe.scale = (1.0, 0.94, 1.0)
    stripe.rotation_euler = (math.radians(6), math.radians(tilt_deg), 0.0)
    stripe.data.materials.append(stripe_mat)
    smooth_object(stripe, 1)
    group.append(stripe)
    return group


def create_curve_tube(name, points, mat, bevel_depth=0.022):
    curve_data = bpy.data.curves.new(name + "_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = bevel_depth
    curve_data.bevel_resolution = 8
    curve_data.resolution_u = 24
    curve_data.use_fill_caps = True

    spline = curve_data.splines.new("NURBS")
    spline.points.add(len(points) - 1)
    for idx, pt in enumerate(points):
        spline.points[idx].co = (pt[0], pt[1], pt[2], 1.0)
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(points))

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def create_face(level, eye_mat, lid_mat, blush_mat, water_mat, lean_y=0.0, slump=0.0):
    objs = []
    fy = -0.60 + lean_y * 0.24
    ez = 0.34 - slump * 0.08
    ex = 0.20

    if level in (1, 2, 3, 4):
        for side in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(
                segments=24, ring_count=16, radius=0.082,
                location=(side * ex, fy, ez)
            )
            eye = bpy.context.active_object
            eye.name = f"OBJ_Eye_{side}"
            eye.scale = (0.95, 0.65, 1.18 if level == 1 else (1.05 if level == 2 else 0.96))
            eye.data.materials.append(eye_mat)
            smooth_object(eye, 1)
            objs.append(eye)

            # Tiny glossy highlight catchlight dot (white)
            if level in (1, 2):
                bpy.ops.mesh.primitive_uv_sphere_add(
                    segments=12, ring_count=8, radius=0.022,
                    location=(side * ex - 0.025, fy - 0.048, ez + 0.032)
                )
                dot = bpy.context.active_object
                dot.data.materials.append(lid_mat)
                objs.append(dot)

            # Droopy heavy eyelids for Lv.3 (worried) & Lv.4 (exhausted ghost)
            if level == 3:
                brow_pts = [
                    (side * (ex - 0.085), fy - 0.03, ez + 0.105),
                    (side * (ex + 0.085), fy - 0.03, ez + 0.072),
                ]
                objs.append(create_curve_tube(f"OBJ_Brow_{side}", brow_pts, eye_mat, 0.018))
            elif level == 4:
                bpy.ops.mesh.primitive_uv_sphere_add(
                    segments=20, ring_count=12, radius=0.092,
                    location=(side * ex, fy - 0.008, ez + 0.038)
                )
                lid = bpy.context.active_object
                lid.scale = (1.05, 0.72, 0.56)
                lid.rotation_euler = (0, math.radians(-side * 12), 0)
                lid.data.materials.append(lid_mat)
                smooth_object(lid, 1)
                objs.append(lid)
    else:
        # Lv.5: Zen peaceful closed eyes (u u)
        for side in (-1, 1):
            pts = []
            for k in range(11):
                u = (k / 10.0) * 2.0 - 1.0  # -1..1
                px = side * ex + u * 0.085
                pz = ez - (1.0 - u * u) * 0.045
                pts.append((px, fy - 0.02, pz))
            objs.append(create_curve_tube(f"OBJ_ZenEye_{side}", pts, eye_mat, 0.022))

    # Mouth per level
    mz = ez - 0.165
    if level == 1:
        # Big happy smile
        pts = [(u * 0.13, fy - 0.025, mz + (u * u) * 0.065 - 0.02) for u in [-1, -0.6, -0.3, 0, 0.3, 0.6, 1]]
        objs.append(create_curve_tube("OBJ_Mouth", pts, eye_mat, 0.022))
        # Cute cheek blush
        for side in (-1, 1):
            bpy.ops.mesh.primitive_uv_sphere_add(
                segments=16, ring_count=12, radius=0.065,
                location=(side * 0.33, fy + 0.05, ez - 0.09)
            )
            bl = bpy.context.active_object
            bl.scale = (1.2, 0.45, 0.72)
            bl.data.materials.append(blush_mat)
            objs.append(bl)
    elif level == 2:
        # Confident smirk/smile
        pts = [(u * 0.10, fy - 0.025, mz + (u * u) * 0.04 - 0.01) for u in [-1, -0.5, 0, 0.5, 1]]
        objs.append(create_curve_tube("OBJ_Mouth", pts, eye_mat, 0.02))
    elif level == 3:
        # Stressed frown / panting open mouth
        pts = [(u * 0.12, fy - 0.025, mz - (u * u) * 0.045 + 0.02) for u in [-1, -0.5, 0, 0.5, 1]]
        objs.append(create_curve_tube("OBJ_Mouth", pts, eye_mat, 0.022))
    elif level == 4:
        # Classic wavy '~' exhausted ghost mouth
        pts = []
        for k in range(17):
            u = (k / 16.0) * 2.0 - 1.0
            px = u * 0.13
            pz = mz + math.sin(u * math.pi * 2.0) * 0.024
            pts.append((px, fy - 0.025, pz))
        objs.append(create_curve_tube("OBJ_Mouth", pts, eye_mat, 0.02))
    else:
        # Lv.5 tiny serene resigned 'o' mouth
        bpy.ops.mesh.primitive_torus_add(
            major_segments=24, minor_segments=12,
            major_radius=0.042, minor_radius=0.016,
            location=(0.0, fy - 0.022, mz - 0.01)
        )
        o_m = bpy.context.active_object
        o_m.rotation_euler = (math.radians(90), 0, 0)
        o_m.data.materials.append(eye_mat)
        objs.append(o_m)

    # Sweat drops for Lv.2 (1 drop), Lv.3 (3 drops), Lv.4 (2 drops)
    sweat_coords = {
        2: [(0.44, fy + 0.08, ez + 0.14, 0.048)],
        3: [
            (0.47, fy + 0.06, ez + 0.16, 0.062),
            (0.54, fy + 0.12, ez - 0.02, 0.048),
            (-0.46, fy + 0.08, ez + 0.10, 0.052),
        ],
        4: [
            (0.47, fy + 0.08, ez + 0.10, 0.052),
            (-0.46, fy + 0.10, ez + 0.02, 0.044),
        ],
    }
    for idx, (sx, sy, sz, sr) in enumerate(sweat_coords.get(level, [])):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=sr, location=(sx, sy, sz))
        drop = bpy.context.active_object
        drop.name = f"OBJ_Sweat_{idx}"
        drop.scale = (0.78, 0.72, 1.38)
        drop.data.materials.append(water_mat)
        smooth_object(drop, 1)
        objs.append(drop)

    return objs


def create_dumbbell(loc, rot_deg, scale_val, rubber_mat, metal_mat):
    parent = bpy.data.objects.new("OBJ_Dumbbell_Root", None)
    bpy.context.collection.objects.link(parent)
    parent.location = loc
    parent.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    parent.scale = (scale_val, scale_val, scale_val)

    # Knurled metal handle
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.055, depth=0.62, location=(0, 0, 0))
    bar = bpy.context.active_object
    bar.rotation_euler = (0, math.radians(90), 0)
    bar.data.materials.append(metal_mat)
    smooth_object(bar, 0)
    bar.parent = parent

    # Hex beveled weights
    for side in (-1, 1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.19, depth=0.19, location=(side * 0.28, 0, 0))
        w = bpy.context.active_object
        w.rotation_euler = (0, math.radians(90), 0)
        bev = w.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.025
        bev.segments = 3
        w.data.materials.append(rubber_mat)
        smooth_object(w, 0)
        w.parent = parent

    return parent


def create_halo(z_pos, mat):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=64,
        minor_segments=20,
        major_radius=0.38,
        minor_radius=0.042,
        location=(0.0, 0.0, z_pos),
    )
    halo = bpy.context.active_object
    halo.name = "OBJ_Halo"
    halo.rotation_euler = (math.radians(10), math.radians(-8), 0.0)
    halo.data.materials.append(mat)
    smooth_object(halo, 1)
    return halo


def create_gym_card(loc, rot_deg, body_mat, stripe_mat):
    parent = bpy.data.objects.new("OBJ_MemberCard_Root", None)
    bpy.context.collection.objects.link(parent)
    parent.location = loc
    parent.rotation_euler = tuple(math.radians(a) for a in rot_deg)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0))
    card = bpy.context.active_object
    card.scale = (0.42, 0.26, 0.018)
    bev = card.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.03
    bev.segments = 3
    card.data.materials.append(body_mat)
    smooth_object(card, 0)
    card.parent = parent

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.06, 0.011))
    stripe = bpy.context.active_object
    stripe.scale = (0.36, 0.045, 0.004)
    stripe.data.materials.append(stripe_mat)
    stripe.parent = parent
    return parent


def setup_camera_and_lights(rim_rgb, key_energy=185):
    # Camera: crisp 60mm portrait lens framed generously for overhead dumbbell / halo / dropped props
    cam_data = bpy.data.cameras.new("CAM_Hero")
    cam_data.lens = 60
    cam_obj = bpy.data.objects.new("CAM_Hero", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    cam_obj.location = (0.22, -6.15, 0.32)

    direction = Vector((0.0, 0.0, 0.02)) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam_obj

    def add_area(name, loc, target, energy, size, color):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        return lobj

    # Top-front soft studio key
    add_area("LIGHT_Key", (-1.8, -3.2, 3.0), (0, 0, 0.2), key_energy, 3.2, (0.96, 0.98, 1.0))
    # Strong colored right rim light
    add_area("LIGHT_RimR", (2.8, 1.5, 1.4), (0, 0, 0.1), 320, 2.2, rim_rgb)
    # Secondary cool left rim light
    add_area("LIGHT_RimL", (-2.6, 1.2, 0.8), (0, 0, 0.1), 190, 2.0, (0.68, 0.82, 1.0))
    # Gentle lower bounce fill
    add_area("LIGHT_Fill", (0.2, -2.5, -1.8), (0, 0, -0.2), 75, 2.8, (0.85, 0.90, 1.0))


LEVEL_CONFIGS = [
    {
        "level": 1,
        "slug": "ghost-lv1",
        "base_rgba": (0.88, 0.99, 0.95, 1.0),
        "rim_rgb": (0.18, 0.90, 0.62),  # Emerald Mint #2EE59D
        "band_rgba": (0.10, 0.82, 0.54, 1.0),
        "transmission": 0.28,
        "alpha": 0.96,
        "rim_strength": 1.35,
        "slump": 0.0,
        "lean_y": -0.04,
        "band_tilt": 0.0,
        "body_rot": (0.0, 0.0, 4.0),
        "body_z": 0.16,
    },
    {
        "level": 2,
        "slug": "ghost-lv2",
        "base_rgba": (0.89, 0.97, 0.98, 1.0),
        "rim_rgb": (0.30, 0.88, 0.78),  # Soft Mint-Cyan
        "band_rgba": (0.18, 0.76, 0.66, 1.0),
        "transmission": 0.36,
        "alpha": 0.93,
        "rim_strength": 1.25,
        "slump": 0.08,
        "lean_y": -0.08,
        "band_tilt": -3.0,
        "body_rot": (4.0, 0.0, 8.0),
        "body_z": 0.12,
    },
    {
        "level": 3,
        "slug": "ghost-lv3",
        "base_rgba": (0.98, 0.94, 0.86, 1.0),
        "rim_rgb": (1.0, 0.71, 0.28),  # Warm Amber #FFB547
        "band_rgba": (0.96, 0.62, 0.16, 1.0),
        "transmission": 0.46,
        "alpha": 0.88,
        "rim_strength": 1.45,
        "slump": 0.22,
        "lean_y": -0.18,
        "band_tilt": 9.0,
        "body_rot": (9.0, -4.0, 10.0),
        "body_z": 0.04,
    },
    {
        "level": 4,
        "slug": "ghost-lv4",
        "base_rgba": (0.96, 0.88, 0.88, 1.0),
        "rim_rgb": (1.0, 0.35, 0.21),  # Signal Coral #FF5A36
        "band_rgba": (0.95, 0.30, 0.18, 1.0),
        "transmission": 0.64,
        "alpha": 0.78,
        "rim_strength": 1.65,
        "slump": 0.38,
        "lean_y": -0.06,
        "band_tilt": -11.0,
        "body_rot": (-5.0, -8.0, -6.0),
        "body_z": 0.18,
    },
    {
        "level": 5,
        "slug": "ghost-lv5",
        "base_rgba": (0.95, 0.90, 0.93, 1.0),
        "rim_rgb": (1.0, 0.44, 0.32),  # Ethereal Coral-Gold
        "band_rgba": (0.95, 0.35, 0.24, 1.0),
        "transmission": 0.74,
        "alpha": 0.68,
        "rim_strength": 1.85,
        "slump": 0.46,
        "lean_y": 0.0,
        "band_tilt": -14.0,
        "body_rot": (-8.0, -10.0, -8.0),
        "body_z": 0.22,
    },
]


def build_level_scene(cfg):
    clear_scene()
    configure_render(samples=40, res=640)
    level = cfg["level"]

    ghost_mat = make_ghost_material(
        f"MAT_Ghost_Lv{level}",
        cfg["base_rgba"],
        cfg["rim_rgb"],
        transmission=cfg["transmission"],
        alpha=cfg["alpha"],
        rim_strength=cfg["rim_strength"],
    )
    band_mat = make_solid_mat(f"MAT_Band_Lv{level}", cfg["band_rgba"], roughness=0.58, coat=0.1)
    stripe_mat = make_solid_mat("MAT_White", (0.96, 0.97, 0.99, 1.0), roughness=0.32, coat=0.2)
    eye_mat = make_solid_mat("MAT_ObsidianEye", (0.04, 0.05, 0.07, 1.0), roughness=0.08, coat=0.95)
    blush_mat = make_solid_mat("MAT_Blush", (1.0, 0.48, 0.56, 1.0), roughness=0.5, emission_rgb=(1.0, 0.45, 0.55), emission_strength=0.25)
    water_mat = make_water_mat("MAT_Sweat")
    rubber_mat = make_solid_mat("MAT_DumbbellRubber", (0.08, 0.09, 0.12, 1.0), roughness=0.68, coat=0.05)
    metal_mat = make_solid_mat("MAT_DumbbellMetal", (0.72, 0.76, 0.82, 1.0), roughness=0.26, metallic=0.88)
    card_mat = make_solid_mat("MAT_Card", (0.12, 0.15, 0.20, 1.0), roughness=0.22, coat=0.8)
    halo_mat = make_solid_mat(
        "MAT_Halo",
        (1.0, 0.86, 0.52, 1.0),
        roughness=0.15,
        metallic=0.2,
        emission_rgb=(1.0, 0.78, 0.36),
        emission_strength=3.6,
    )

    root = bpy.data.objects.new("GHOST_ROOT", None)
    bpy.context.collection.objects.link(root)
    root.location = (0.0, 0.0, cfg["body_z"])
    root.rotation_euler = tuple(math.radians(a) for a in cfg["body_rot"])

    body = create_ghost_body(
        "OBJ_GhostBody",
        ghost_mat,
        slump=cfg["slump"],
        skirt_flare=0.14 + cfg["slump"] * 0.16,
        tail_wave=0.12,
        lean_y=cfg["lean_y"],
    )
    body.parent = root

    for b_obj in create_sweatband(
        band_mat,
        stripe_mat,
        z_pos=0.67 - cfg["slump"] * 0.11,
        tilt_deg=cfg["band_tilt"],
        lean_y=cfg["lean_y"],
    ):
        b_obj.parent = root

    for f_obj in create_face(
        level,
        eye_mat,
        stripe_mat,
        blush_mat,
        water_mat,
        lean_y=cfg["lean_y"],
        slump=cfg["slump"],
    ):
        f_obj.parent = root

    # Arms + props by level
    if level == 1:
        # Both arms lifting dumbbell triumphantly overhead!
        al = create_arm("OBJ_Arm_L", ghost_mat, (-0.58, -0.14, 0.54), (15, 38, 12))
        ar = create_arm("OBJ_Arm_R", ghost_mat, (0.58, -0.14, 0.54), (15, -38, -12))
        al.parent = root
        ar.parent = root
        db = create_dumbbell((0.0, -0.24, 1.12), (8, 0, -5), 1.02, rubber_mat, metal_mat)
        db.parent = root
    elif level == 2:
        # Right arm resting dumbbell near shoulder, left arm swinging
        al = create_arm("OBJ_Arm_L", ghost_mat, (-0.64, -0.10, 0.02), (-18, 28, 8))
        ar = create_arm("OBJ_Arm_R", ghost_mat, (0.62, -0.16, 0.28), (22, -48, -10))
        al.parent = root
        ar.parent = root
        db = create_dumbbell((0.72, -0.18, 0.58), (12, -25, 18), 0.92, rubber_mat, metal_mat)
        db.parent = root
    elif level == 3:
        # Struggling uphill: left arm near brow, right arm dragging heavy dumbbell low
        al = create_arm("OBJ_Arm_L", ghost_mat, (-0.54, -0.28, 0.36), (42, 46, 18))
        ar = create_arm("OBJ_Arm_R", ghost_mat, (0.62, -0.18, -0.18), (-25, -18, 6))
        al.parent = root
        ar.parent = root
        db = create_dumbbell((0.68, -0.28, -0.58), (10, 18, -22), 0.98, rubber_mat, metal_mat)
        db.parent = root
    elif level == 4:
        # Limp droopy arms, dumbbell dropped below, floating membership card
        al = create_arm("OBJ_Arm_L", ghost_mat, (-0.66, -0.05, -0.14), (8, 16, 0))
        ar = create_arm("OBJ_Arm_R", ghost_mat, (0.66, -0.05, -0.14), (8, -16, 0))
        al.parent = root
        ar.parent = root
        create_dumbbell((-0.34, -0.12, -1.04), (6, 4, 24), 1.05, rubber_mat, metal_mat)
        create_gym_card((0.52, -0.35, -0.98), (12, -14, -22), card_mat, band_mat)
    else:
        # Lv.5 Angel Donor: Halo overhead + limp surrender arms + dropped dumbbell + floating card
        al = create_arm("OBJ_Arm_L", ghost_mat, (-0.68, -0.06, -0.06), (5, 36, 0))
        ar = create_arm("OBJ_Arm_R", ghost_mat, (0.68, -0.06, -0.06), (5, -36, 0))
        al.parent = root
        ar.parent = root
        halo = create_halo(1.18, halo_mat)
        halo.parent = root
        create_dumbbell((-0.36, -0.12, -1.06), (4, 8, 28), 1.02, rubber_mat, metal_mat)
        create_gym_card((0.52, -0.32, -0.96), (16, -18, -18), card_mat, band_mat)

    setup_camera_and_lights(cfg["rim_rgb"])


def main():
    for cfg in LEVEL_CONFIGS:
        build_level_scene(cfg)
        out_path = os.path.join(OUT_DIR, f"{cfg['slug']}.png")
        bpy.context.scene.render.filepath = out_path
        print(f"[GhostRender] Rendering {cfg['slug']} -> {out_path}", flush=True)
        bpy.ops.render.render(write_still=True)

        # Save Lv.4 as editable master .blend too
        if cfg["level"] == 4:
            bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
            print(f"[GhostRender] Saved master blend -> {BLEND_PATH}", flush=True)

    print("[GhostRender] ALL 5 LEVELS DONE", flush=True)


if __name__ == "__main__":
    main()
