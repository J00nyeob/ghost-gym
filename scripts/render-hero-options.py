import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Euler

PROJECT_DIR = "/Users/joonyeob/.gemini/antigravity/scratch/ghost-gym"
PREVIEW_DIR = os.path.join(PROJECT_DIR, "public/previews")
FRAMES_OPT1_DIR = "/tmp/ghost_hero_opt1_frames"
FRAMES_OPT3_DIR = "/tmp/ghost_hero_opt3_frames"
os.makedirs(PREVIEW_DIR, exist_ok=True)
os.makedirs(FRAMES_OPT1_DIR, exist_ok=True)
os.makedirs(FRAMES_OPT3_DIR, exist_ok=True)

# Exact hero dark background (#0b0d11 in linear sRGB approx)
BG_LINEAR = (0.0033, 0.0044, 0.0066, 1.0)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_input(node, names, val):
    for n in names:
        if n in node.inputs:
            node.inputs[n].default_value = val
            return


def configure_eevee(samples=24, res_x=600, res_y=600, transparent=False):
    scene = bpy.context.scene
    # Blender 5.x EEVEE Next (hardware Metal GPU raytraced reflections + soft shadows!)
    for eng in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        try:
            scene.render.engine = eng
            break
        except Exception:
            continue
    print(f"[HeroRender] Engine: {scene.render.engine} ({res_x}x{res_y}, {samples} spp)", flush=True)

    eevee = scene.eevee
    if hasattr(eevee, "taa_render_samples"):
        eevee.taa_render_samples = samples
    if hasattr(eevee, "use_raytracing"):
        eevee.use_raytracing = True
    if hasattr(eevee, "use_shadows"):
        eevee.use_shadows = True
    if hasattr(eevee, "use_soft_shadows"):
        eevee.use_soft_shadows = True
    if hasattr(eevee, "use_gtao"):
        eevee.use_gtao = True

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.image_settings.color_depth = "8"

    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.22

    world = bpy.data.worlds.new("WORLD_HeroDark")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = BG_LINEAR
        bg.inputs["Strength"].default_value = 1.0


def configure_cycles(samples=14, res=512, transparent=False):
    configure_eevee(samples=24, res_x=600, res_y=600, transparent=transparent)


def smooth_obj(obj, subsurf=1):
    for p in obj.data.polygons:
        p.use_smooth = True
    if subsurf > 0:
        m = obj.modifiers.new("Subsurf", "SUBSURF")
        m.levels = subsurf
        m.render_levels = subsurf


def make_mat(
    name,
    rgba,
    roughness=0.45,
    metallic=0.0,
    coat=0.1,
    emission_rgb=None,
    emission_strength=0.0,
    transmission=0.0,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    set_input(bsdf, ["Base Color"], rgba)
    set_input(bsdf, ["Roughness"], roughness)
    set_input(bsdf, ["Metallic"], metallic)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], coat)
    if transmission > 0:
        set_input(bsdf, ["Transmission Weight", "Transmission"], transmission)
    if emission_rgb and emission_strength > 0:
        set_input(bsdf, ["Emission Color", "Emission"], (*emission_rgb, 1.0))
        set_input(bsdf, ["Emission Strength"], emission_strength)
    # Ghost frosted glass material tuned for both EEVEE Next raytracing & Cycles
    if hasattr(mat, "use_raytrace_refraction"):
        mat.use_raytrace_refraction = True
    return mat


def make_ghost_glass_mat(name="MAT_Ghost_Hero"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    set_input(bsdf, ["Base Color"], (1.0, 0.92, 0.89, 1.0))
    set_input(bsdf, ["Roughness"], 0.15)
    set_input(bsdf, ["IOR"], 1.42)
    set_input(bsdf, ["Transmission Weight", "Transmission"], 0.0)
    set_input(bsdf, ["Subsurface Weight", "Subsurface"], 0.32)
    set_input(bsdf, ["Subsurface Scale"], 0.12)
    set_input(bsdf, ["Coat Weight", "Clearcoat"], 1.0)
    set_input(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.04)

    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.38
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (0.10, 0.06, 0.06, 1.0)
    ramp.color_ramp.elements[1].position = 0.88
    ramp.color_ramp.elements[1].color = (1.0, 0.40, 0.26, 1.0)
    nt.links.new(lw.outputs["Facing"], ramp.inputs["Fac"])
    set_input(bsdf, ["Emission Strength"], 1.55)
    if "Emission Color" in bsdf.inputs:
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Emission Color"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_rounded_box(name, size, loc, mat, bevel=0.06, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    obj.rotation_euler = tuple(math.radians(a) for a in rot)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        b = obj.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = 3
        b.limit_method = "ANGLE"
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    if parent:
        obj.parent = parent
    return obj


def build_mini_ghost(scale=0.55, parent=None):
    """Reusable Apple/Toss frosted-glass ghost rig rooted at an Empty."""
    root = bpy.data.objects.new("GHOST_Root", None)
    bpy.context.collection.objects.link(root)
    root.scale = (scale, scale, scale)
    if parent:
        root.parent = parent

    mat_body = make_ghost_glass_mat()
    mat_eye = make_mat("MAT_Ghost_Eye", (0.04, 0.05, 0.08, 1.0), roughness=0.08, coat=1.0)
    mat_band = make_mat("MAT_Ghost_Band", (0.98, 0.42, 0.30, 1.0), roughness=0.5)
    mat_stripe = make_mat("MAT_Ghost_Stripe", (0.98, 0.99, 1.0, 1.0), roughness=0.4)
    mat_halo = make_mat(
        "MAT_Ghost_Halo",
        (1.0, 0.94, 0.80, 1.0),
        roughness=0.1,
        emission_rgb=(1.0, 0.78, 0.48),
        emission_strength=5.5,
    )
    mat_db_metal = make_mat("MAT_Dumbbell_Bar", (0.72, 0.76, 0.82, 1.0), roughness=0.22, metallic=0.85)
    mat_db_wt = make_mat("MAT_Dumbbell_Weight", (0.16, 0.19, 0.25, 1.0), roughness=0.38, metallic=0.25)

    # Sculpted ghost body mesh (facing -Y)
    mesh = bpy.data.meshes.new("GhostBodyMesh")
    body = bpy.data.objects.new("GHOST_Body", mesh)
    bpy.context.collection.objects.link(body)
    bm = bmesh.new()
    seg_u, seg_v, lobes = 36, 22, 6
    rings = []
    top_v = bm.verts.new((0.0, 0.0, 1.02))
    for iv in range(1, seg_v):
        t = iv / (seg_v - 1)
        if t < 0.42:
            ang = (t / 0.42) * (math.pi * 0.5)
            r_base = 0.65 * math.sin(ang)
            z_base = 0.40 + (1.02 - 0.40) * math.cos(ang)
        else:
            s = (t - 0.42) / 0.58
            r_base = 0.65 + 0.16 * (s ** 1.35)
            z_base = 0.40 - s * 1.24
        ring = []
        for iu in range(seg_u):
            th = (iu / seg_u) * math.tau
            wm = max(0.0, (t - 0.55) / 0.45) ** 1.6
            r = r_base + math.cos(th * lobes) * 0.055 * wm
            z = z_base + math.cos(th * lobes) * 0.13 * wm
            ring.append(bm.verts.new((r * math.cos(th), r * 0.94 * math.sin(th), z)))
        rings.append(ring)
    bot_v = bm.verts.new((0.0, 0.0, -0.74))
    for iu in range(seg_u):
        bm.faces.new((top_v, rings[0][iu], rings[0][(iu + 1) % seg_u]))
    for ir in range(len(rings) - 1):
        for iu in range(seg_u):
            nxt = (iu + 1) % seg_u
            bm.faces.new((rings[ir][iu], rings[ir + 1][iu], rings[ir + 1][nxt], rings[ir][nxt]))
    for iu in range(seg_u):
        bm.faces.new((rings[-1][(iu + 1) % seg_u], rings[-1][iu], bot_v))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    body.data.materials.append(mat_body)
    smooth_obj(body, 2)
    body.parent = root

    # Eyes (facing -Y)
    for sx in (-0.21, 0.21):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.078, location=(sx, -0.60, 0.36))
        eye = bpy.context.active_object
        eye.scale = (1.0, 0.65, 1.15)
        eye.data.materials.append(mat_eye)
        smooth_obj(eye, 1)
        eye.parent = root

    # Cute arms
    for sx, rz in ((-0.72, 22), (0.72, -22)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=1.0, location=(sx, -0.05, 0.05))
        arm = bpy.context.active_object
        arm.scale = (0.16, 0.15, 0.30)
        arm.rotation_euler = (math.radians(-10), math.radians(rz), 0.0)
        arm.data.materials.append(mat_body)
        smooth_obj(arm, 1)
        arm.parent = root

    # Sweatband + crisp white stripe
    bpy.ops.mesh.primitive_torus_add(major_segments=44, minor_segments=16, major_radius=0.615, minor_radius=0.082, location=(0.0, 0.0, 0.64))
    band = bpy.context.active_object
    band.scale = (1.0, 0.94, 1.3)
    band.rotation_euler = (math.radians(6), math.radians(-8), 0.0)
    band.data.materials.append(mat_band)
    smooth_obj(band, 1)
    band.parent = root

    bpy.ops.mesh.primitive_torus_add(major_segments=48, minor_segments=12, major_radius=0.68, minor_radius=0.022, location=(0.0, 0.0, 0.64))
    stripe = bpy.context.active_object
    stripe.scale = (1.0, 0.94, 1.0)
    stripe.rotation_euler = (math.radians(6), math.radians(-8), 0.0)
    stripe.data.materials.append(mat_stripe)
    smooth_obj(stripe, 1)
    stripe.parent = root

    # Floating angel halo (animatable height/scale)
    bpy.ops.mesh.primitive_torus_add(major_segments=48, minor_segments=16, major_radius=0.38, minor_radius=0.042, location=(0.0, 0.0, 1.38))
    halo = bpy.context.active_object
    halo.name = "GHOST_Halo"
    halo.rotation_euler = (math.radians(10), math.radians(-6), 0.0)
    halo.data.materials.append(mat_halo)
    smooth_obj(halo, 1)
    halo.parent = root

    # Cute miniature dumbbell floating right next to ghost (camera-facing side)
    db_root = bpy.data.objects.new("GHOST_Dumbbell", None)
    bpy.context.collection.objects.link(db_root)
    db_root.location = (-0.82, -0.34, -0.08)
    db_root.parent = root

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.048, depth=0.62, location=(0, 0, 0), rotation=(0, math.radians(90), 0))
    bar = bpy.context.active_object
    bar.data.materials.append(mat_db_metal)
    smooth_obj(bar, 0)
    bar.parent = db_root
    for sx in (-0.28, 0.28):
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.16, depth=0.14, location=(sx, 0, 0), rotation=(0, math.radians(90), 0))
        wt = bpy.context.active_object
        wt.data.materials.append(mat_db_wt)
        smooth_obj(wt, 1)
        wt.parent = db_root

    return root, halo, db_root


def add_streetlight(name, loc, rot_z=0.0, scale=1.0, parent=None):
    mat_pole = make_mat(f"MAT_Pole_{name}", (0.14, 0.16, 0.20, 1.0), roughness=0.35, metallic=0.75)
    mat_lamp = make_mat(
        f"MAT_Lamp_{name}",
        (1.0, 0.88, 0.65, 1.0),
        roughness=0.15,
        emission_rgb=(1.0, 0.72, 0.36),
        emission_strength=10.0,
    )
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    root.location = loc
    root.rotation_euler = (0, 0, math.radians(rot_z))
    root.scale = (scale, scale, scale)
    if parent:
        root.parent = parent

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.055, depth=2.3, location=(0, 0, 1.15))
    pole = bpy.context.active_object
    pole.data.materials.append(mat_pole)
    pole.parent = root

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.04, depth=0.7, location=(0, -0.32, 2.25), rotation=(math.radians(82), 0, 0))
    arm = bpy.context.active_object
    arm.data.materials.append(mat_pole)
    arm.parent = root

    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=12, radius=0.14, location=(0, -0.62, 2.22))
    bulb = bpy.context.active_object
    bulb.scale = (1.1, 1.3, 0.6)
    bulb.data.materials.append(mat_lamp)
    bulb.parent = root

    # Warm downward pool light
    ldata = bpy.data.lights.new(f"LGT_{name}", type="POINT")
    ldata.energy = 65.0 * (scale ** 2)
    ldata.color = (1.0, 0.74, 0.42)
    ldata.shadow_soft_size = 0.25
    lobj = bpy.data.objects.new(f"LGT_{name}", ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = (0, -0.62, 2.02)
    lobj.parent = root
    return root


def add_gym_sign(name, loc, rot=(0, 0, 0), scale=1.0, parent=None):
    """Stylized glowing 3D coral-orange GYM neon sign (board + glowing dumbbell icon + 24H text)."""
    mat_frame = make_mat(f"MAT_SignFrame_{name}", (0.08, 0.10, 0.14, 1.0), roughness=0.3, metallic=0.6)
    mat_neon = make_mat(
        f"MAT_SignNeon_{name}",
        (1.0, 0.45, 0.30, 1.0),
        roughness=0.1,
        emission_rgb=(1.0, 0.34, 0.18),
        emission_strength=7.5,
    )
    mat_mint = make_mat(
        f"MAT_SignMint_{name}",
        (0.20, 0.92, 0.65, 1.0),
        roughness=0.1,
        emission_rgb=(0.18, 0.90, 0.62),
        emission_strength=5.0,
    )

    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    root.location = loc
    root.rotation_euler = tuple(math.radians(a) for a in rot)
    root.scale = (scale, scale, scale)
    if parent:
        root.parent = parent

    add_rounded_box(f"{name}_Board", (1.65, 0.14, 0.68), (0, 0, 0), mat_frame, bevel=0.04, parent=root)

    # Glowing coral border bar
    add_rounded_box(f"{name}_TopGlow", (1.52, 0.16, 0.045), (0, -0.02, 0.27), mat_neon, bevel=0.01, parent=root)
    add_rounded_box(f"{name}_BotGlow", (1.52, 0.16, 0.045), (0, -0.02, -0.27), mat_neon, bevel=0.01, parent=root)

    # 3D Text "24H GYM"
    bpy.ops.object.text_add(location=(-0.68, -0.09, -0.12), rotation=(math.radians(90), 0, 0))
    txt = bpy.context.active_object
    txt.data.body = "24H GYM"
    txt.data.size = 0.31
    txt.data.extrude = 0.035
    txt.data.bevel_depth = 0.008
    txt.data.materials.append(mat_neon)
    txt.parent = root

    # Small mint "AI #1" indicator dot
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.06, location=(0.68, -0.09, 0.15))
    dot = bpy.context.active_object
    dot.data.materials.append(mat_mint)
    dot.parent = root

    # Subtle coral neon bounce light
    ldata = bpy.data.lights.new(f"LGT_Neon_{name}", type="POINT")
    ldata.energy = 45.0 * (scale ** 2)
    ldata.color = (1.0, 0.35, 0.20)
    ldata.shadow_soft_size = 0.35
    lobj = bpy.data.objects.new(f"LGT_Neon_{name}", ldata)
    bpy.context.collection.objects.link(lobj)
    lobj.location = (0, -0.55, 0.0)
    lobj.parent = root
    return root


# ==============================================================================
# OPTION 1: 야간 서울 언덕길 산책 시네마틱 루프
# ==============================================================================
def build_option1_street():
    clear_scene()
    configure_cycles(samples=14, res=512, transparent=False)

    mat_asphalt = make_mat("MAT_Asphalt_Wet", (0.045, 0.052, 0.068, 1.0), roughness=0.26, coat=0.55)
    mat_curb = make_mat("MAT_Curb", (0.11, 0.12, 0.16, 1.0), roughness=0.55)
    mat_lane = make_mat("MAT_LaneLine", (0.85, 0.88, 0.94, 1.0), roughness=0.35, emission_rgb=(0.7, 0.78, 0.95), emission_strength=0.45)
    mat_bldg_dark = make_mat("MAT_Bldg_Dark", (0.065, 0.075, 0.105, 1.0), roughness=0.58)
    mat_bldg_mid = make_mat("MAT_Bldg_Mid", (0.095, 0.105, 0.145, 1.0), roughness=0.52)
    mat_win_warm = make_mat("MAT_Win_Warm", (1.0, 0.84, 0.56, 1.0), roughness=0.1, emission_rgb=(1.0, 0.75, 0.38), emission_strength=3.8)
    mat_win_mint = make_mat("MAT_Win_Mint", (0.28, 0.92, 0.72, 1.0), roughness=0.1, emission_rgb=(0.18, 0.90, 0.62), emission_strength=3.2)

    # Uphill container tilted by 15 degrees around Y (rising towards +X!)
    slope_deg = 15.0
    slope_rad = math.radians(slope_deg)
    street = bpy.data.objects.new("STREET_Root", None)
    bpy.context.collection.objects.link(street)

    # Inclined wet asphalt road slab
    road = add_rounded_box("OBJ_HillRoad", (8.2, 2.5, 0.35), (0.2, 0.0, -0.2), mat_asphalt, bevel=0.05, rot=(0, -slope_deg, 0), parent=street)

    # Sidewalk ledge on the back (+Y)
    add_rounded_box("OBJ_Sidewalk", (8.2, 0.95, 0.48), (0.2, 1.58, -0.08), mat_curb, bevel=0.04, rot=(0, -slope_deg, 0), parent=street)

    # Dashed center lane markings along the hill
    for i in range(-3, 5):
        x = i * 1.05
        z = x * math.tan(slope_rad) + 0.02
        add_rounded_box(f"OBJ_Dash_{i}", (0.48, 0.09, 0.02), (x, 0.0, z), mat_lane, bevel=0.005, rot=(0, -slope_deg, 0), parent=street)

    # Stylized Seoul neighborhood buildings lining the uphill back edge
    # Left cozy apartment (home) with parapet & rooftop detail
    add_rounded_box("OBJ_HomeBldg", (1.65, 1.5, 2.55), (-2.65, 2.55, 0.72), mat_bldg_dark, bevel=0.06, parent=street)
    add_rounded_box("OBJ_HomeParapet", (1.72, 1.56, 0.14), (-2.65, 2.55, 2.02), mat_curb, bevel=0.03, parent=street)
    for row in (0.68, 1.32):
        for col in (-3.02, -2.32):
            add_rounded_box(f"OBJ_HomeWin_{row}_{col}", (0.34, 0.08, 0.36), (col, 1.78, row), mat_win_warm, bevel=0.015, parent=street)

    # Mid uphill Seoul convenience store + 2F/3F studio (architectural, not blocky)
    add_rounded_box("OBJ_MidBldg", (1.78, 1.55, 2.95), (-0.42, 2.65, 1.42), mat_bldg_mid, bevel=0.06, parent=street)
    add_rounded_box("OBJ_MidParapet", (1.84, 1.62, 0.12), (-0.42, 2.65, 2.92), mat_curb, bevel=0.025, parent=street)
    # 1F convenience store awning + mint glowing strip + storefront glass
    add_rounded_box("OBJ_StoreAwning", (1.46, 0.34, 0.14), (-0.42, 1.76, 1.02), mat_bldg_dark, bevel=0.02, parent=street)
    add_rounded_box("OBJ_StoreMintBar", (1.44, 0.08, 0.055), (-0.42, 1.58, 1.02), mat_win_mint, bevel=0.01, parent=street)
    add_rounded_box("OBJ_StoreWindow", (1.32, 0.08, 0.56), (-0.42, 1.85, 0.62), mat_win_warm, bevel=0.02, parent=street)
    # 2F & 3F sleek 3-column Seoul studio windows
    for row in (1.58, 2.22):
        for col in (-0.90, -0.42, 0.06):
            add_rounded_box(f"OBJ_MidWin_{row}_{col}", (0.28, 0.08, 0.34), (col, 1.85, row), mat_win_warm, bevel=0.015, parent=street)

    # Top of the hill: AI #1 24H GYM building!
    add_rounded_box("OBJ_GymBldg", (2.2, 1.65, 3.45), (2.25, 2.55, 2.28), mat_bldg_dark, bevel=0.06, parent=street)
    add_rounded_box("OBJ_GymParapet", (2.28, 1.72, 0.14), (2.25, 2.55, 4.02), mat_curb, bevel=0.03, parent=street)
    add_rounded_box("OBJ_GymWindow", (1.58, 0.08, 0.72), (2.25, 1.70, 1.42), mat_win_warm, bevel=0.02, parent=street)
    # Unobstructed glowing 24H GYM sign positioned clearly to the right of Lamp2
    add_gym_sign("OBJ_GymSign", (2.26, 1.58, 2.74), rot=(0, 0, -10), scale=0.88, parent=street)

    # 2 warm streetlights along the hill sidewalk (positioned clear of the 24H GYM sign!)
    add_streetlight("Lamp1", (-1.65, 1.32, -1.65 * math.tan(slope_rad) + 0.14), rot_z=0, scale=0.84, parent=street)
    add_streetlight("Lamp2", (0.72, 1.32, 0.72 * math.tan(slope_rad) + 0.14), rot_z=0, scale=0.80, parent=street)

    # Star Ghost on the uphill street!
    ghost_root, halo, dumbbell = build_mini_ghost(scale=0.64)

    # Studio rim + cool moonlight fill so translucent glass ghost pops brilliantly
    for lname, energy, color, loc, rot, size in [
        ("LGT_MoonKey", 220, (0.72, 0.84, 1.0), (-3.8, -5.2, 5.2), (52, 0, -34), 3.2),
        ("LGT_CoralRim", 190, (1.0, 0.44, 0.28), (3.8, -2.5, 3.4), (62, 0, 52), 2.5),
        ("LGT_MintUnder", 75, (0.20, 0.90, 0.64), (-2.2, -3.5, 0.5), (85, 0, -25), 2.0),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(lname, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot)

    # Camera: crisp 3/4 street angle looking slightly uphill
    cam_data = bpy.data.cameras.new("CAM_Opt1_Street")
    cam_data.lens = 45
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = 7.4
    cam_data.dof.aperture_fstop = 4.5
    cam = bpy.data.objects.new("CAM_Opt1_Street", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (-0.95, -6.9, 2.45)
    direction = Vector((0.32, 0.55, 1.05)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    # Seamless 60-frame animation:
    # 0->32: ghost bobs uphill enthusiastically toward 24H GYM (facing 3/4 toward viewer so both eyes read!)
    # 32->42: hits steep grade, leans back in cute exhaustion, halo pops, dumbbell droops
    # 42->60: hilariously drifts back downhill seamlessly to start!
    total_frames = 60
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = total_frames
    scene.render.fps = 20

    def eval_opt1_frame(frame_idx):
        t = (frame_idx - 1) / total_frames  # 0.0 -> <1.0 (periodic!)
        if t < 0.54:
            u = t / 0.54
            ease = 0.5 - 0.5 * math.cos(math.pi * u)
            x = -1.70 + ease * 2.45  # -1.70 -> +0.75
            bob = abs(math.sin(u * math.pi * 4.0)) * 0.14
            roll = -10.0 + math.sin(u * math.pi * 4.0) * 5.0  # eager uphill lean right
            pitch = -6.0 * (1.0 - 0.4 * u)
            yaw = 24.0  # 3/4 toward camera & uphill so BOTH eyes + dumbbell show!
            halo_z = 1.36 + 0.04 * math.sin(t * math.tau * 2)
            halo_s = 0.88 + 0.16 * u
            db_z = -0.02 + bob * 0.45
            db_rot = math.sin(u * math.pi * 4.0) * 18.0
        elif t < 0.72:
            u = (t - 0.54) / 0.18
            x = 0.75 + math.sin(u * math.pi) * 0.05
            bob = math.sin(u * math.pi * 2) * 0.05
            roll = 10.0 * math.sin(u * math.pi)  # exhausted tilt back downhill!
            pitch = 12.0 * math.sin(u * math.pi)
            yaw = 24.0 - 32.0 * u  # turns directly toward viewer (-8 deg) in cute defeat!
            halo_z = 1.44 + 0.12 * math.sin(u * math.pi)
            halo_s = 1.04 + 0.26 * math.sin(u * math.pi)
            db_z = -0.10 - 0.34 * math.sin(u * math.pi)
            db_rot = -32.0 * math.sin(u * math.pi)
        else:
            u = (t - 0.72) / 0.28
            ease = 0.5 - 0.5 * math.cos(math.pi * u)
            x = 0.75 - ease * 2.45  # smoothly glides back downhill to -1.70
            bob = 0.10 + math.sin(u * math.pi) * 0.12
            roll = 8.0 * (1.0 - ease) - 10.0 * ease
            pitch = 6.0 * (1.0 - ease) - 6.0 * ease
            yaw = -8.0 + 32.0 * ease  # smoothly turns back to +24 deg at t=1
            halo_z = 1.40 - 0.04 * ease
            halo_s = 1.12 - 0.24 * ease
            db_z = -0.18 + 0.16 * ease
            db_rot = -15.0 * (1.0 - ease)

        z = x * math.tan(slope_rad) + 0.78 + bob
        ghost_root.location = (x, -0.05, z)
        ghost_root.rotation_euler = (
            math.radians(pitch),
            math.radians(roll),
            math.radians(yaw),
        )
        halo.location = (0.0, 0.0, halo_z)
        halo.scale = (halo_s, halo_s, halo_s)
        dumbbell.location = (-0.82, -0.34, db_z)
        dumbbell.rotation_euler = (0.0, math.radians(db_rot), 0.0)

    return eval_opt1_frame, total_frames


# ==============================================================================
# OPTION 3: 3D 아이소메트릭 내 동네 블록 순찰 디오라마
# ==============================================================================
def build_option3_isometric():
    clear_scene()
    configure_cycles(samples=14, res=512, transparent=False)

    mat_base = make_mat("MAT_Iso_Base", (0.055, 0.065, 0.09, 1.0), roughness=0.42, coat=0.35)
    mat_terrace = make_mat("MAT_Iso_Terrace", (0.085, 0.098, 0.132, 1.0), roughness=0.48, coat=0.2)
    mat_road = make_mat("MAT_Iso_Road", (0.032, 0.038, 0.052, 1.0), roughness=0.25, coat=0.6)
    mat_road_glow = make_mat(
        "MAT_Iso_RoadGlow",
        (1.0, 0.42, 0.26, 1.0),
        roughness=0.2,
        emission_rgb=(1.0, 0.35, 0.20),
        emission_strength=2.8,
    )
    mat_bldg_home = make_mat("MAT_Iso_Home", (0.14, 0.16, 0.21, 1.0), roughness=0.38, coat=0.3)
    mat_bldg_gym = make_mat("MAT_Iso_Gym", (0.10, 0.12, 0.17, 1.0), roughness=0.28, metallic=0.15, coat=0.6)
    mat_win_warm = make_mat("MAT_Iso_WinWarm", (1.0, 0.85, 0.55, 1.0), roughness=0.1, emission_rgb=(1.0, 0.76, 0.40), emission_strength=4.2)
    mat_mint = make_mat("MAT_Iso_Mint", (0.18, 0.90, 0.62, 1.0), roughness=0.2, emission_rgb=(0.18, 0.90, 0.62), emission_strength=3.8)
    mat_coral = make_mat("MAT_Iso_Coral", (1.0, 0.35, 0.22, 1.0), roughness=0.2, emission_rgb=(1.0, 0.35, 0.22), emission_strength=5.5)
    mat_tree = make_mat("MAT_Iso_Tree", (0.10, 0.36, 0.28, 1.0), roughness=0.55)
    mat_trunk = make_mat("MAT_Iso_Trunk", (0.18, 0.13, 0.10, 1.0), roughness=0.7)

    island = bpy.data.objects.new("ISO_IslandRoot", None)
    bpy.context.collection.objects.link(island)

    # Floating rounded-square neighborhood island base with subtle rim bevel
    add_rounded_box("ISO_BaseSlab", (4.8, 4.4, 0.56), (0, 0, -0.28), mat_base, bevel=0.18, parent=island)

    # Terraced Korean hillside topography rising cleanly Left (-X) -> Right (+X) with ZERO ramp clipping!
    add_rounded_box("ISO_HillMid", (2.35, 2.85, 0.44), (1.12, 0.45, 0.22), mat_terrace, bevel=0.12, parent=island)
    add_rounded_box("ISO_HillPeak", (1.95, 2.10, 0.56), (1.32, 0.85, 0.70), mat_terrace, bevel=0.12, parent=island)

    # Steep, 100% unobstructed uphill road running left-front (-1.25, z=0.08) -> right-top (+1.25, z=1.04)
    add_rounded_box("ISO_HillRamp", (2.68, 0.84, 0.12), (0.0, -0.68, 0.50), mat_road, bevel=0.025, rot=(0, -21.0, 0), parent=island)
    # Glowing coral route line down center of the ramp
    add_rounded_box("ISO_RouteLine", (2.42, 0.10, 0.04), (0.0, -0.68, 0.58), mat_road_glow, bevel=0.01, rot=(0, -21.0, 0), parent=island)

    # Miniature hill steps climbing alongside the back edge of the ramp
    for i in range(6):
        t = i / 5.0
        sx = -0.95 + t * 1.85
        sz = 0.08 + t * 0.82
        add_rounded_box(f"ISO_Step_{i}", (0.24, 0.26, 0.10), (sx, -0.10, sz), mat_terrace, bevel=0.015, parent=island)

    # Far-Left: Cozy Home Studio Apartment ("내 집") + floating mint pin — clear of the road!
    add_rounded_box("ISO_HomeBldg", (1.06, 1.12, 1.24), (-1.75, 0.65, 0.62), mat_bldg_home, bevel=0.07, parent=island)
    add_rounded_box("ISO_HomeRoof", (1.14, 1.20, 0.10), (-1.75, 0.65, 1.28), mat_terrace, bevel=0.03, parent=island)
    for wz in (0.44, 0.88):
        add_rounded_box(f"ISO_HomeWinY_{wz}", (0.28, 0.06, 0.24), (-1.75, 0.08, wz), mat_win_warm, bevel=0.01, parent=island)
        add_rounded_box(f"ISO_HomeWinX_{wz}", (0.06, 0.28, 0.24), (-2.29, 0.65, wz), mat_win_warm, bevel=0.01, parent=island)
    # Floating mint Home dot beacon
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.14, location=(-1.75, 0.65, 1.62))
    home_pin = bpy.context.active_object
    home_pin.data.materials.append(mat_mint)
    home_pin.parent = island

    # Front-Right lower slab: Tiny Korean Subway Exit canopy ("역") — sitting cleanly on BaseSlab
    add_rounded_box("ISO_SubwayCanopy", (0.86, 0.56, 0.44), (1.35, -1.56, 0.22), mat_bldg_gym, bevel=0.04, parent=island)
    add_rounded_box("ISO_SubwayStripe", (0.88, 0.58, 0.07), (1.35, -1.56, 0.45), mat_mint, bevel=0.015, parent=island)

    # Top-Right Peak: AI #1 24H GYM Building + glowing roof dumbbell + "24H" coral facade badge!
    add_rounded_box("ISO_GymBldg", (1.38, 1.38, 1.48), (1.38, 0.92, 1.72), mat_bldg_gym, bevel=0.08, parent=island)
    add_rounded_box("ISO_GymGlass1", (1.02, 0.06, 0.46), (1.38, 0.22, 1.42), mat_win_warm, bevel=0.015, parent=island)
    add_rounded_box("ISO_GymGlass2", (0.06, 1.02, 0.46), (0.68, 0.92, 1.42), mat_win_warm, bevel=0.015, parent=island)
    # Glowing coral strip above gym glass
    add_rounded_box("ISO_GymNeonBar", (1.08, 0.08, 0.07), (1.38, 0.21, 1.88), mat_coral, bevel=0.015, parent=island)
    # Glowing coral roof halo ring + sleek 3D dumbbell roof topper
    bpy.ops.mesh.primitive_torus_add(major_segments=40, minor_segments=14, major_radius=0.52, minor_radius=0.036, location=(1.38, 0.92, 2.52))
    gym_ring = bpy.context.active_object
    gym_ring.data.materials.append(mat_coral)
    gym_ring.parent = island

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.058, depth=0.78, location=(1.38, 0.92, 2.80), rotation=(0, math.radians(90), math.radians(-18)))
    roof_bar = bpy.context.active_object
    roof_bar.data.materials.append(mat_coral)
    roof_bar.parent = island
    for d in (-0.32, 0.32):
        dx = d * math.cos(math.radians(-18))
        dy = d * math.sin(math.radians(-18))
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.18, depth=0.14, location=(1.38 + dx, 0.92 + dy, 2.80), rotation=(0, math.radians(90), math.radians(-18)))
        rw = bpy.context.active_object
        rw.data.materials.append(mat_coral)
        smooth_obj(rw, 1)
        rw.parent = island

    # Cute stylized trees framing the island without blocking the ghost
    for i, (tx, ty, tz) in enumerate([(-1.72, -1.35, 0.02), (-0.52, 1.48, 0.44), (1.88, -0.58, 0.44)]):
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.055, depth=0.36, location=(tx, ty, tz + 0.18))
        tr = bpy.context.active_object
        tr.data.materials.append(mat_trunk)
        tr.parent = island
        bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=12, radius=0.26, location=(tx, ty, tz + 0.48))
        cr = bpy.context.active_object
        cr.scale = (1.0, 1.0, 1.15)
        cr.data.materials.append(mat_tree)
        smooth_obj(cr, 1)
        cr.parent = island

    # 1 warm streetlight midway up the hill (behind the road)
    add_streetlight("IsoLamp", (-0.18, 0.48, 0.46), rot_z=0, scale=0.48, parent=island)

    # Star Ghost patrolling the steep left-to-right uphill road — clearly facing 3/4 toward viewer!
    ghost_root, halo, dumbbell = build_mini_ghost(scale=0.58, parent=island)

    # Studio 3-point Apple/Toss product lighting + subtle rim so dark island base pops cleanly
    for lname, energy, color, loc, rot, size in [
        ("LGT_IsoKey", 380, (0.94, 0.96, 1.0), (-4.8, -7.2, 8.2), (42, 0, -32), 4.5),
        ("LGT_IsoCoral", 250, (1.0, 0.42, 0.26), (5.8, -2.5, 4.8), (58, 0, 58), 3.4),
        ("LGT_IsoMint", 180, (0.22, 0.92, 0.66), (-5.8, 3.2, 3.5), (65, 0, -120), 3.4),
        ("LGT_IsoEdge", 90, (0.45, 0.60, 0.95), (0.0, -7.5, 0.8), (82, 0, 0), 5.0),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(lname, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot)

    # Isometric 3/4 camera (72mm) showcasing steep hill slope left->right + ghost face clearly!
    cam_data = bpy.data.cameras.new("CAM_Opt3_Iso")
    cam_data.lens = 72
    cam = bpy.data.objects.new("CAM_Opt3_Iso", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (-5.2, -10.4, 7.6)
    direction = Vector((0.05, 0.10, 0.92)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    total_frames = 60
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = total_frames
    scene.render.fps = 20

    def eval_opt3_frame(frame_idx):
        t = (frame_idx - 1) / total_frames
        # Gentle VisionOS-style levitation & subtle parallax sway of the whole island
        island.location = (0.0, 0.0, math.sin(t * math.tau) * 0.08)
        island.rotation_euler = (0.0, 0.0, math.radians(math.sin(t * math.tau) * 3.2))

        # Ghost climbs left-to-right up the glowing steep ramp from x=-1.12 -> x=+0.82, facing 3/4 camera!
        if t < 0.55:
            u = t / 0.55
            ease = 0.5 - 0.5 * math.cos(math.pi * u)
            gx = -1.12 + ease * 1.94  # -1.12 -> +0.82
            bob = abs(math.sin(u * math.pi * 4.0)) * 0.13
            pitch = -6.0
            roll = -12.0 + math.sin(u * math.pi * 4.0) * 5.0  # leans forward uphill (+X)
            yaw = 18.0  # facing camera 3/4 uphill so BOTH eyes + sweatband + dumbbell pop!
            halo_s = 0.90 + 0.16 * u
            db_z = -0.02 + bob * 0.4
        elif t < 0.72:
            u = (t - 0.55) / 0.17
            gx = 0.82 + math.sin(u * math.pi) * 0.05
            bob = math.sin(u * math.pi * 2) * 0.05
            pitch = 14.0 * math.sin(u * math.pi)
            roll = 12.0 * math.sin(u * math.pi)  # tilts back downhill in exhaustion!
            yaw = 18.0 - 42.0 * u  # turns directly toward camera (-24 deg)
            halo_s = 1.06 + 0.28 * math.sin(u * math.pi)
            db_z = -0.10 - 0.30 * math.sin(u * math.pi)
        else:
            u = (t - 0.72) / 0.28
            ease = 0.5 - 0.5 * math.cos(math.pi * u)
            gx = 0.82 - ease * 1.94  # glides smoothly back down to Home!
            bob = 0.10 + math.sin(u * math.pi) * 0.10
            pitch = 6.0 * (1.0 - ease) - 6.0 * ease
            roll = 8.0 * (1.0 - ease) - 12.0 * ease
            yaw = -24.0 + 42.0 * ease  # smoothly returns to +18 deg
            halo_s = 1.15 - 0.25 * ease
            db_z = -0.18 + 0.16 * ease

        # Exact ramp surface height along x in [-1.12, 0.82] (ramp tilted 21 deg at center x=0, z=0.50)
        z_surface = 0.56 + gx * math.tan(math.radians(21.0))
        ghost_root.location = (gx, -0.68, z_surface + 0.62 + bob)
        ghost_root.rotation_euler = (
            math.radians(pitch),
            math.radians(roll),
            math.radians(yaw),
        )
        halo.scale = (halo_s, halo_s, halo_s)
        dumbbell.location = (-0.82, -0.34, db_z)

    return eval_opt3_frame, total_frames


# ==============================================================================
# OPTION 1 WIDESCREEN (16:9 Full-Bleed Cinema Hero): 야간 서울 언덕길 산책 풀블리드
# Left-center third holds ghost + 24H GYM; right side opens into moody wide night
# street & silhouette skyline so Hero typography floats cleanly with zero box seam!
# ==============================================================================
def build_option1_widescreen():
    clear_scene()
    configure_eevee(samples=16, res_x=1152, res_y=648, transparent=False)

    mat_asphalt = make_mat("MAT_Asphalt_Wet", (0.042, 0.048, 0.064, 1.0), roughness=0.24, coat=0.62)
    mat_curb = make_mat("MAT_Curb", (0.10, 0.115, 0.15, 1.0), roughness=0.55)
    mat_lane = make_mat("MAT_LaneLine", (0.85, 0.88, 0.94, 1.0), roughness=0.35, emission_rgb=(0.7, 0.78, 0.95), emission_strength=0.45)
    mat_bldg_dark = make_mat("MAT_Bldg_Dark", (0.055, 0.065, 0.092, 1.0), roughness=0.58)
    mat_bldg_mid = make_mat("MAT_Bldg_Mid", (0.082, 0.092, 0.128, 1.0), roughness=0.52)
    mat_bldg_far = make_mat("MAT_Bldg_Far", (0.032, 0.038, 0.056, 1.0), roughness=0.68)
    mat_win_warm = make_mat("MAT_Win_Warm", (1.0, 0.84, 0.56, 1.0), roughness=0.1, emission_rgb=(1.0, 0.75, 0.38), emission_strength=3.6)
    mat_win_dim = make_mat("MAT_Win_Dim", (0.85, 0.65, 0.42, 1.0), roughness=0.22, emission_rgb=(0.90, 0.62, 0.30), emission_strength=0.26)
    mat_win_mint = make_mat("MAT_Win_Mint", (0.28, 0.92, 0.72, 1.0), roughness=0.1, emission_rgb=(0.18, 0.90, 0.62), emission_strength=3.0)

    # Uphill slope tilted 13 deg around Y (sweeping gracefully across the entire 16:9 frame!)
    slope_deg = 13.0
    slope_rad = math.radians(slope_deg)
    street = bpy.data.objects.new("STREET_WideRoot", None)
    bpy.context.collection.objects.link(street)

    # Ultra-wide continuous wet asphalt road + sidewalk (never clips at left/right edges!)
    add_rounded_box("OBJ_HillRoad", (24.0, 3.4, 0.40), (1.8, -0.25, 1.8 * math.tan(slope_rad) - 0.22), mat_asphalt, bevel=0.05, rot=(0, -slope_deg, 0), parent=street)
    add_rounded_box("OBJ_Sidewalk", (24.0, 1.15, 0.52), (1.8, 1.72, 1.8 * math.tan(slope_rad) - 0.08), mat_curb, bevel=0.04, rot=(0, -slope_deg, 0), parent=street)

    # Dashed center lane markings stretching all the way across the frame
    for i in range(-8, 11):
        x = i * 1.15
        z = x * math.tan(slope_rad) + 0.02
        add_rounded_box(f"OBJ_Dash_{i}", (0.52, 0.09, 0.02), (x, -0.10, z), mat_lane, bevel=0.005, rot=(0, -slope_deg, 0), parent=street)

    # Far-left neighborhood villa silhouette (fills left edge cleanly)
    add_rounded_box("OBJ_FarLeftBldg", (2.1, 1.6, 2.5), (-5.2, 2.75, 0.05), mat_bldg_far, bevel=0.06, parent=street)
    for row in (-0.15, 0.45):
        for col in (-5.65, -4.85):
            add_rounded_box(f"OBJ_FLWin_{row}_{col}", (0.34, 0.08, 0.34), (col, 1.94, row), mat_win_dim, bevel=0.015, parent=street)

    # Left cozy apartment (home)
    add_rounded_box("OBJ_HomeBldg", (1.75, 1.55, 2.65), (-2.95, 2.65, 0.65), mat_bldg_dark, bevel=0.06, parent=street)
    add_rounded_box("OBJ_HomeParapet", (1.82, 1.62, 0.14), (-2.95, 2.65, 2.00), mat_curb, bevel=0.03, parent=street)
    for row in (0.62, 1.28):
        for col in (-3.32, -2.60):
            add_rounded_box(f"OBJ_HomeWin_{row}_{col}", (0.34, 0.08, 0.36), (col, 1.86, row), mat_win_warm, bevel=0.015, parent=street)

    # Mid uphill Seoul convenience store + 2F/3F studio
    add_rounded_box("OBJ_MidBldg", (1.85, 1.55, 3.05), (-0.70, 2.72, 1.38), mat_bldg_mid, bevel=0.06, parent=street)
    add_rounded_box("OBJ_MidParapet", (1.92, 1.62, 0.12), (-0.70, 2.72, 2.94), mat_curb, bevel=0.025, parent=street)
    add_rounded_box("OBJ_StoreAwning", (1.50, 0.34, 0.14), (-0.70, 1.82, 0.96), mat_bldg_dark, bevel=0.02, parent=street)
    add_rounded_box("OBJ_StoreMintBar", (1.48, 0.08, 0.055), (-0.70, 1.64, 0.96), mat_win_mint, bevel=0.01, parent=street)
    add_rounded_box("OBJ_StoreWindow", (1.36, 0.08, 0.56), (-0.70, 1.92, 0.56), mat_win_warm, bevel=0.02, parent=street)
    for row in (1.52, 2.18):
        for col in (-1.20, -0.70, -0.20):
            add_rounded_box(f"OBJ_MidWin_{row}_{col}", (0.28, 0.08, 0.34), (col, 1.92, row), mat_win_warm, bevel=0.015, parent=street)

    # Hero Landmark (Center-Left peak): AI #1 24H GYM building!
    add_rounded_box("OBJ_GymBldg", (2.25, 1.65, 3.55), (1.85, 2.65, 2.18), mat_bldg_dark, bevel=0.06, parent=street)
    add_rounded_box("OBJ_GymParapet", (2.32, 1.72, 0.14), (1.85, 2.65, 3.98), mat_curb, bevel=0.03, parent=street)
    add_rounded_box("OBJ_GymWindow", (1.60, 0.08, 0.72), (1.85, 1.80, 1.32), mat_win_warm, bevel=0.02, parent=street)
    add_gym_sign("OBJ_GymSign", (1.88, 1.66, 2.66), rot=(0, 0, -6), scale=0.88, parent=street)

    # Right half: intentionally moody darker Seoul skyline silhouettes (gives breathing room behind right-side Hero text!)
    add_rounded_box("OBJ_RightBldg1", (2.4, 1.7, 3.8), (4.65, 2.95, 2.75), mat_bldg_far, bevel=0.07, parent=street)
    for row in (2.35, 3.05):
        for col in (4.10, 4.95):
            add_rounded_box(f"OBJ_R1Win_{row}_{col}", (0.34, 0.08, 0.36), (col, 2.08, row), mat_win_dim, bevel=0.015, parent=street)

    add_rounded_box("OBJ_RightBldg2", (2.8, 1.8, 4.2), (7.65, 3.15, 3.35), mat_bldg_far, bevel=0.07, parent=street)
    for row in (3.10, 3.85):
        for col in (7.10, 7.95):
            add_rounded_box(f"OBJ_R2Win_{row}_{col}", (0.36, 0.08, 0.36), (col, 2.24, row), mat_win_dim, bevel=0.015, parent=street)

    # Distant background tower silhouettes for depth across the 16:9 skyline
    add_rounded_box("OBJ_Skyline1", (2.2, 1.5, 5.2), (-2.0, 5.6, 2.6), mat_bldg_far, bevel=0.08, parent=street)
    add_rounded_box("OBJ_Skyline2", (2.5, 1.5, 6.0), (3.4, 6.0, 3.4), mat_bldg_far, bevel=0.08, parent=street)
    add_rounded_box("OBJ_Skyline3", (2.8, 1.5, 5.6), (6.8, 6.2, 3.6), mat_bldg_far, bevel=0.08, parent=street)

    # 3 warm streetlights pacing the wide uphill street (all clear of 24H GYM sign!)
    add_streetlight("Lamp0", (-4.10, 1.38, -4.10 * math.tan(slope_rad) + 0.14), rot_z=0, scale=0.82, parent=street)
    add_streetlight("Lamp1", (-1.85, 1.38, -1.85 * math.tan(slope_rad) + 0.14), rot_z=0, scale=0.84, parent=street)
    add_streetlight("Lamp2", (0.42, 1.38, 0.42 * math.tan(slope_rad) + 0.14), rot_z=0, scale=0.80, parent=street)
    add_streetlight("Lamp3", (3.55, 1.38, 3.55 * math.tan(slope_rad) + 0.14), rot_z=0, scale=0.78, parent=street)

    # Star Ghost climbing the hill on the left-center third of the widescreen frame!
    ghost_root, halo, dumbbell = build_mini_ghost(scale=0.68)

    # Studio rim + cool moonlight fill focused on the ghost & left-center street
    for lname, energy, color, loc, rot, size in [
        ("LGT_MoonKey", 240, (0.72, 0.84, 1.0), (-4.2, -5.8, 5.4), (52, 0, -30), 3.6),
        ("LGT_CoralRim", 210, (1.0, 0.44, 0.28), (3.4, -2.8, 3.4), (62, 0, 48), 2.6),
        ("LGT_MintUnder", 85, (0.20, 0.90, 0.64), (-2.6, -3.8, 0.5), (85, 0, -22), 2.4),
    ]:
        ld = bpy.data.lights.new(lname, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(lname, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = tuple(math.radians(a) for a in rot)

    # Widescreen Cinema Camera (35mm): pulls back slightly so full rooftops & night sky breathe,
    # keeping ghost + 24H GYM in the LEFT HALF while right half stays spacious & moody for Hero copy!
    cam_data = bpy.data.cameras.new("CAM_Opt1_Wide")
    cam_data.lens = 35
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = 8.6
    cam_data.dof.aperture_fstop = 4.2
    cam = bpy.data.objects.new("CAM_Opt1_Wide", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = (1.15, -8.45, 2.70)
    direction = Vector((1.95, 0.55, 1.48)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    total_frames = 60
    scene = bpy.context.scene
    scene.frame_start = 1
    scene.frame_end = total_frames
    scene.render.fps = 20

    def eval_opt1_wide_frame(frame_idx):
        t = (frame_idx - 1) / total_frames
        if t < 0.54:
            u = t / 0.54
            ease = 0.5 - 0.5 * math.cos(math.pi * u)
            x = -2.35 + ease * 2.85  # -2.35 -> +0.50 (entire journey framed in left-center half!)
            bob = abs(math.sin(u * math.pi * 4.0)) * 0.14
            roll = -10.0 + math.sin(u * math.pi * 4.0) * 5.0
            pitch = -6.0 * (1.0 - 0.4 * u)
            yaw = 24.0
            halo_z = 1.36 + 0.04 * math.sin(t * math.tau * 2)
            halo_s = 0.88 + 0.16 * u
            db_z = -0.02 + bob * 0.45
            db_rot = math.sin(u * math.pi * 4.0) * 18.0
        elif t < 0.72:
            u = (t - 0.54) / 0.18
            x = 0.50 + math.sin(u * math.pi) * 0.05
            bob = math.sin(u * math.pi * 2) * 0.05
            roll = 10.0 * math.sin(u * math.pi)
            pitch = 12.0 * math.sin(u * math.pi)
            yaw = 24.0 - 32.0 * u
            halo_z = 1.44 + 0.12 * math.sin(u * math.pi)
            halo_s = 1.04 + 0.26 * math.sin(u * math.pi)
            db_z = -0.10 - 0.34 * math.sin(u * math.pi)
            db_rot = -32.0 * math.sin(u * math.pi)
        else:
            u = (t - 0.72) / 0.28
            ease = 0.5 - 0.5 * math.cos(math.pi * u)
            x = 0.50 - ease * 2.85
            bob = 0.10 + math.sin(u * math.pi) * 0.12
            roll = 8.0 * (1.0 - ease) - 10.0 * ease
            pitch = 6.0 * (1.0 - ease) - 6.0 * ease
            yaw = -8.0 + 32.0 * ease
            halo_z = 1.40 - 0.04 * ease
            halo_s = 1.12 - 0.24 * ease
            db_z = -0.18 + 0.16 * ease
            db_rot = -15.0 * (1.0 - ease)

        z = x * math.tan(slope_rad) + 0.78 + bob
        ghost_root.location = (x, -0.05, z)
        ghost_root.rotation_euler = (
            math.radians(pitch),
            math.radians(roll),
            math.radians(yaw),
        )
        halo.location = (0.0, 0.0, halo_z)
        halo.scale = (halo_s, halo_s, halo_s)
        dumbbell.location = (-0.82, -0.34, db_z)
        dumbbell.rotation_euler = (0.0, math.radians(db_rot), 0.0)

    return eval_opt1_wide_frame, total_frames


def render_wide_still():
    fn, _ = build_option1_widescreen()
    fn(24)
    out = os.path.join(PROJECT_DIR, "public/images/hero-night-hill-poster.png")
    bpy.context.scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print(f"[WideStill] Saved {out}", flush=True)


def render_wide_animation():
    import shutil
    import time

    wide_dir = "/tmp/ghost_hero_wide_frames"
    os.makedirs(wide_dir, exist_ok=True)
    t0 = time.time()
    fn, n = build_option1_widescreen()
    for f in range(1, n + 1):
        fn(f)
        out_f = os.path.join(wide_dir, f"f_{f:03d}.png")
        bpy.context.scene.render.filepath = out_f
        bpy.ops.render.render(write_still=True)
        if f == 24:
            shutil.copy2(out_f, os.path.join(PROJECT_DIR, "public/images/hero-night-hill-poster.png"))
    print(f"[WideAnim] Finished ({n} frames in {time.time() - t0:.1f}s)", flush=True)


def render_stills():
    # Option 1 hero still (frame 28: climbing mid-hill with halo & 24H GYM behind)
    fn1, _ = build_option1_street()
    fn1(26)
    out1 = os.path.join(PREVIEW_DIR, "hero-opt1-still.png")
    bpy.context.scene.render.filepath = out1
    bpy.ops.render.render(write_still=True)
    print(f"[Still] Saved {out1}", flush=True)

    # Option 3 hero still (frame 28: ghost midway up floating isometric hill island)
    fn3, _ = build_option3_isometric()
    fn3(26)
    out3 = os.path.join(PREVIEW_DIR, "hero-opt3-still.png")
    bpy.context.scene.render.filepath = out3
    bpy.ops.render.render(write_still=True)
    print(f"[Still] Saved {out3}", flush=True)


def render_animations():
    import shutil
    import time

    # Option 1 48-frame sequence (16fps = 3.0s seamless loop)
    t0 = time.time()
    fn1, n1 = build_option1_street()
    for f in range(1, n1 + 1):
        fn1(f)
        out_f = os.path.join(FRAMES_OPT1_DIR, f"f_{f:03d}.png")
        bpy.context.scene.render.filepath = out_f
        bpy.ops.render.render(write_still=True)
        if f == 21:
            shutil.copy2(out_f, os.path.join(PREVIEW_DIR, "hero-opt1-still.png"))
    print(f"[Anim] Option 1 finished ({n1} frames in {time.time() - t0:.1f}s)", flush=True)

    # Option 3 48-frame sequence (16fps = 3.0s seamless loop)
    t1 = time.time()
    fn3, n3 = build_option3_isometric()
    for f in range(1, n3 + 1):
        fn3(f)
        out_f = os.path.join(FRAMES_OPT3_DIR, f"f_{f:03d}.png")
        bpy.context.scene.render.filepath = out_f
        bpy.ops.render.render(write_still=True)
        if f == 21:
            shutil.copy2(out_f, os.path.join(PREVIEW_DIR, "hero-opt3-still.png"))
    print(f"[Anim] Option 3 finished ({n3} frames in {time.time() - t1:.1f}s)", flush=True)


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if "--wide" in argv and "--animate" in argv:
        render_wide_animation()
    elif "--wide" in argv:
        render_wide_still()
    elif "--animate" in argv:
        render_animations()
    else:
        render_stills()
