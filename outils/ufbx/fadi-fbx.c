/* Adaptateur pur de Fadi. Aucune lecture de fichier, aucun accès réseau. */
#include "ufbx.h"
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#define MIO ((size_t)1024 * 1024)
#define MAX_FICHIER (32 * MIO)
#define MAX_NOEUDS 4096u
#define MAX_SOMMETS 2000000u
#define MAX_TRIANGLES 2000000u
#define MAX_FACE 4096u
#define MAX_MATIERES 4096u

static ufbx_scene *scene;
static double *positions;
static uint32_t *triangles; /* indices logiques et indice de matière par triangle */
static double pose[16], couleur[3];
static uint32_t nombre_sommets, nombre_triangles;
static const ufbx_node *noeud;
static unsigned omis;

static void effacer_maillage(void) {
    free(positions);
    free(triangles);
    positions = NULL;
    triangles = NULL;
    nombre_sommets = nombre_triangles = 0;
    noeud = NULL;
}
void fadi_fermer(void) {
    effacer_maillage();
    if (scene) ufbx_free_scene(scene);
    scene = NULL;
    omis = 0;
}
int fadi_ouvrir(const void *data, size_t taille) {
    fadi_fermer();
    if (!data || !taille || taille > MAX_FICHIER) return -1;
    ufbx_load_opts o = {0};
    o.file_format = UFBX_FILE_FORMAT_FBX;
    o.load_external_files = false;
    o.ignore_embedded = true;
    o.ignore_animation = true;
    o.skip_skin_vertices = true;
    o.skip_mesh_parts = true;
    o.node_depth_limit = 128;
    o.temp_allocator.memory_limit = 96 * MIO;
    o.result_allocator.memory_limit = 96 * MIO;
    ufbx_error erreur;
    scene = ufbx_load_memory(data, taille, &o, &erreur);
    if (!scene) return erreur.type == UFBX_ERROR_OUT_OF_MEMORY || erreur.type == UFBX_ERROR_MEMORY_LIMIT ? -1 : -2;
    if (scene->nodes.count > MAX_NOEUDS || scene->materials.count > MAX_MATIERES) {
        fadi_fermer();
        return -1;
    }
    if (scene->textures.count) omis |= 1u;
    if (scene->anim_stacks.count) omis |= 2u;
    if (scene->skin_deformers.count || scene->blend_deformers.count) omis |= 4u;
    return 0;
}
unsigned fadi_noeuds(void) { return scene ? (unsigned)scene->nodes.count : 0; }
unsigned fadi_omis(void) { return omis; }
// Ne pas parcourir la chaîne des valeurs par défaut d'ufbx.
static const ufbx_prop *prop_declaree(const char *nom) {
    if (!scene) return NULL;
    const size_t longueur = strlen(nom);
    const ufbx_prop_list props = scene->settings.props.props;
    for (size_t i = 0; i < props.count; i++) {
        const ufbx_prop *p = &props.data[i];
        if (p->name.length == longueur && memcmp(p->name.data, nom, longueur) == 0) return p;
    }
    return NULL;
}
double fadi_unite(void) {
    const ufbx_prop *p = prop_declaree("UnitScaleFactor");
    return p && p->value_real > 0.0 && isfinite(p->value_real) ? p->value_real * 0.01 : 0;
}
/*
 * Repère du fichier (revue F15.7, P1) : les six déclarations UpAxis, FrontAxis, CoordAxis et leurs signes sont lues telles
 * qu'écrites. Aucune déclarée : 0 (saisie demandée avant dimensions et pose). Toutes déclarées, valeurs entières exactes
 * (axe 0 à 2, signe -1 ou +1), axes distincts, et repère direct standard : 2 (Y haut, avant +Z, droite +X) ou 3 (Z haut,
 * avant -Y, droite +X), les deux seuls que la Planche convertit. Toute autre déclaration, partielle comprise : 9 (refus
 * motivé), jamais confondue avec une absence.
 */
static int entier_declare(const char *nom, int64_t *v) {
    const ufbx_prop *p = prop_declaree(nom);
    if (!p) return 0;
    if (!isfinite(p->value_real) || p->value_real != (double)p->value_int) return -1;
    *v = p->value_int;
    return 1;
}
unsigned fadi_axe(void) {
    static const char *const axes[3] = { "UpAxis", "FrontAxis", "CoordAxis" };
    static const char *const signes[3] = { "UpAxisSign", "FrontAxisSign", "CoordAxisSign" };
    int64_t axe[3], signe[3];
    int declares = 0, invalides = 0;
    for (int i = 0; i < 3; i++) {
        const int a = entier_declare(axes[i], &axe[i]), s = entier_declare(signes[i], &signe[i]);
        declares += (a != 0) + (s != 0);
        invalides += (a < 0) + (s < 0);
    }
    if (declares == 0) return 0;
    if (declares != 6 || invalides) return 9;
    for (int i = 0; i < 3; i++)
        if (axe[i] < 0 || axe[i] > 2 || (signe[i] != 1 && signe[i] != -1)) return 9;
    if (axe[0] == axe[1] || axe[0] == axe[2] || axe[1] == axe[2]) return 9;
    /* (haut, avant, droite) avec leurs signes. */
    if (axe[0] == 1 && signe[0] == 1 && axe[1] == 2 && signe[1] == 1 && axe[2] == 0 && signe[2] == 1) return 2;
    if (axe[0] == 2 && signe[0] == 1 && axe[1] == 1 && signe[1] == -1 && axe[2] == 0 && signe[2] == 1) return 3;
    return 9; /* repère porté mais non converti par la Planche : refusé avec son motif */
}

int fadi_extraire(unsigned i) {
    effacer_maillage();
    if (!scene || i >= scene->nodes.count) return -2;
    const ufbx_node *n = scene->nodes.data[i];
    const ufbx_mesh *m = n->mesh;
    if (!m) {
        if (n->attrib && n->attrib_type != UFBX_ELEMENT_EMPTY) omis |= 8u;
        return 0;
    }
    if (m->num_vertices > MAX_SOMMETS || m->num_triangles > MAX_TRIANGLES
            || m->max_face_triangles > MAX_FACE || n->materials.count > MAX_MATIERES) return -1;
    if (!m->num_vertices || !m->num_triangles) { omis |= 16u; return 0; }
    positions = malloc(m->num_vertices * 3 * sizeof(double));
    triangles = malloc(m->num_triangles * 4 * sizeof(uint32_t));
    if (!positions || !triangles) { effacer_maillage(); return -1; }
    for (size_t k = 0; k < m->num_vertices; k++) {
        ufbx_vec3 v = m->vertices.data[k];
        if (!isfinite(v.x) || !isfinite(v.y) || !isfinite(v.z)) { effacer_maillage(); return -2; }
        positions[3*k] = v.x; positions[3*k+1] = v.y; positions[3*k+2] = v.z;
    }
    uint32_t indices[MAX_FACE * 3];
    uint32_t sortie = 0;
    for (size_t f = 0; f < m->faces.count; f++) {
        ufbx_face face = m->faces.data[f];
        if (f < m->face_hole.count && m->face_hole.data[f]) { omis |= 32u; continue; }
        if (face.num_indices < 3) { omis |= 16u; continue; }
        uint32_t nt = ufbx_triangulate_face(indices, MAX_FACE*3, m, face);
        if (nt == 0) { omis |= 16u; continue; }
        if ((size_t)sortie + nt > m->num_triangles) { effacer_maillage(); return -2; }
        uint32_t mat = f < m->face_material.count ? m->face_material.data[f] : UINT32_MAX;
        if (mat >= n->materials.count) mat = UINT32_MAX;
        for (uint32_t t = 0; t < nt; t++, sortie++) {
            for (unsigned k = 0; k < 3; k++) {
                uint32_t u = indices[3*t+k];
                if (u >= m->vertex_indices.count || m->vertex_indices.data[u] >= m->num_vertices) { effacer_maillage(); return -2; }
                triangles[4*sortie+k] = m->vertex_indices.data[u];
            }
            triangles[4*sortie+3] = mat;
        }
    }
    if (!sortie) { effacer_maillage(); return 0; }
    ufbx_matrix mat = n->geometry_to_world;
    for (size_t r = 0; r < 3; r++)
        for (size_t c = 0; c < 4; c++) {
            double x = mat.v[3*c+r];
            if (!isfinite(x)) { effacer_maillage(); return -2; }
            pose[4*r+c] = x;
        }
    pose[12] = pose[13] = pose[14] = 0.0;
    pose[15] = 1.0;
    noeud = n;
    nombre_sommets = (uint32_t)m->num_vertices;
    nombre_triangles = sortie;
    return 1;
}

const double *fadi_positions(void) { return positions; }
const uint32_t *fadi_triangles(void) { return triangles; }
const double *fadi_pose(void) { return pose; }
unsigned fadi_sommets(void) { return nombre_sommets; }
unsigned fadi_nombre_triangles(void) { return nombre_triangles; }
unsigned fadi_maillage_id(void) { return noeud ? noeud->mesh->element_id : 0; }
const char *fadi_nom(void) { return noeud ? noeud->name.data : NULL; }
size_t fadi_nom_taille(void) { return noeud ? noeud->name.length : 0; }

static const ufbx_material *matiere(unsigned i) {
    return noeud && i < noeud->materials.count ? noeud->materials.data[i] : NULL;
}
unsigned fadi_matiere_id(unsigned i) {
    const ufbx_material *m = matiere(i);
    return m ? m->element_id : 0;
}
const double *fadi_matiere_couleur(unsigned i) {
    const ufbx_material *m = matiere(i);
    if (!m || !m->fbx.diffuse_color.has_value) return NULL;
    ufbx_vec3 v = m->fbx.diffuse_color.value_vec3;
    if (!isfinite(v.x) || !isfinite(v.y) || !isfinite(v.z)) return NULL;
    couleur[0] = v.x; couleur[1] = v.y; couleur[2] = v.z;
    return couleur;
}
const char *fadi_matiere_nom(unsigned i) {
    const ufbx_material *m = matiere(i);
    return m ? m->name.data : NULL;
}
size_t fadi_matiere_nom_taille(unsigned i) {
    const ufbx_material *m = matiere(i);
    return m ? m->name.length : 0;
}
