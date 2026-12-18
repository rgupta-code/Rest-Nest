"""Render a posed arm in camera space over a clean talking performance."""
import cv2 as cv
import numpy as np


def smooth(x):
    u = np.clip(x, 0, 1)
    return u * u * (3 - 2 * u)


def blur(mask, sigma):
    return cv.GaussianBlur(mask, (0, 0), sigma)


def polygon(shape, points):
    mask = np.zeros(shape, np.uint8)
    cv.fillPoly(mask, [np.int32(points)], 255)
    return mask


def matte(photo, outline, manual):
    # Follow skin/clothing boundaries within a trimap. On skin against
    # skin retain the artist's contour instead of guessing from skin colour.
    shape = photo.shape[:2]
    mask = polygon(shape, outline)
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (19, 19))
    inner, outer = cv.erode(mask, kernel), cv.dilate(mask, kernel)
    labels = np.where(mask, cv.GC_PR_FGD, cv.GC_PR_BGD).astype(np.uint8)
    labels[inner > 0] = cv.GC_FGD
    labels[outer == 0] = cv.GC_BGD
    cv.setRNGSeed(1)
    cv.grabCut(photo, labels, None, None, None, 3, cv.GC_INIT_WITH_MASK)
    refined = labels & 1
    # Reject islands and keep a tight boundary at the face.
    _, components, stats, _ = cv.connectedComponentsWithStats(refined)
    refined = (components == 1 + stats[1:, cv.CC_STAT_AREA].argmax()).astype(np.uint8)
    refined[manual] = mask[manual] // 255
    alpha = smooth((blur(refined.astype(np.float32), 1.65) - .28) / .56)
    return alpha


class Arm:
    def __init__(self, photo, pose):
        shape = photo.shape[:2]
        self.elbow, self.wrist, self.tip, self.swing = (
            np.float32(pose[key]) for key in ('elbow', 'wrist', 'tip', 'swing'))
        self.y, self.x = np.indices(shape, np.float32)
        manual = np.hypot(self.x-self.tip[0], self.y-self.tip[1]) < pose['tipRadius']
        alpha = matte(photo, pose['outline'], manual)
        self.texture = np.dstack((photo * alpha[..., None], alpha))

        # Keep only the stationary shoulder and upper arm from the pose.
        plate = photo.copy()
        keep = polygon(shape, pose['torso'])
        distance = np.hypot(self.x-self.elbow[0], self.y-self.elbow[1])
        cover = cv.dilate(np.uint8(alpha > .25), np.ones((7, 7), np.uint8))
        radius = np.linalg.norm(self.wrist-self.elbow)
        # Only move the segment above the fixed elbow and shoulder.
        exposed = distance > radius*.73
        if "support" in pose:
            exposed = (distance > radius*.31) & (self.x > self.elbow[0])
        keep[(cover > 0) & exposed] = 0
        if 'support' in pose:
            keep |= polygon(shape, pose['support'])
            # Extend the palm with a continuous texture coordinate field.
            palm = pose['palm']
            xs, ys = zip(*palm['edge'])
            first, last = palm['visibleStrip']
            start, end = palm['fade']
            for y in range(ys[0], ys[-1]):
                edge = int(np.interp(y, ys, xs))
                u = np.arange(edge, last)
                mix = smooth((y-ys[0])/start)*smooth((ys[-1]-y)/end)
                source = u + (last-u)*(first-edge)/(last-edge)*mix
                plate[y, edge:last] = photo[y, np.rint(source).astype(int)]
                keep[y, palm['clearFrom']:edge] = 0
                keep[y, edge:last] = 255
        self.plate = plate
        self.keep = blur(keep.astype(np.float32)/255, 2)[..., None]

        self.grid = np.dstack((self.x, self.y))
        self.shadow = smooth(distance/180)
        self.anchor = smooth((distance/radius-.30)/.59) if "support" in pose else smooth((distance/radius-.73)/.26)
        self.bias = np.float32(pose.get("contactOffset", [0, 0]))
        self.retract = np.float32(pose.get("retract", [0, 0]))
        self.knuckle = self.wrist + .60*(self.tip-self.wrist)
        axis = self.tip - self.wrist
        along = (self.grid-self.wrist) @ (axis/np.linalg.norm(axis))
        self.wrist_weight = smooth((along+35)/70)
        self.finger_weight = smooth((along-.60*np.linalg.norm(axis)+19)/38)

    @staticmethod
    def rotate(p, angle):
        c, s = np.cos(angle), np.sin(angle)
        return np.float32([[c,-s],[s,c]]) @ p

    def mapping(self, angles, reach):
        # Rigid forward kinematics. The hand moves as a unit about the
        # wrist. Only the small zones around the joints blend transforms.
        arm, palm, digits = np.cumsum(angles)
        wrist = (self.elbow + self.rotate(self.wrist-self.elbow, arm)
                 + self.bias + self.retract*reach)
        knuckle = wrist + self.rotate(self.knuckle-self.wrist, palm)
        def inverse(origin, dest, angle):
            matrix = cv.getRotationMatrix2D(tuple(map(float, dest)), np.degrees(float(angle)), 1)
            matrix[:,2] += origin-dest
            return cv.transform(self.grid, matrix)

        coords = inverse(self.wrist,wrist,arm)
        coords = cv.blendLinear(coords, inverse(self.wrist,wrist,palm),
                                1-self.wrist_weight, self.wrist_weight)
        coords = cv.blendLinear(coords, inverse(self.knuckle,knuckle,digits),
                                1-self.finger_weight, self.finger_weight)
        return cv.blendLinear(self.grid, coords, 1-self.anchor, self.anchor)

    def motion(self, frame):
        # Relax after contact, hover, then return in a shorter stroke.
        # The wrist leads the fingers on release. All joints settle together.
        cycle = (frame-10)/20
        tap = int(np.floor(cycle))
        phase = cycle-tap
        variation = .08*np.sin(tap*2*np.pi*5/18) + .035*np.sin(tap*2*np.pi*7/18)
        duration = .395 + .028*np.cos(2*np.pi*tap*7/18)
        lag = np.array([0,.024,.05])
        release = smooth((phase-.055-lag)/duration)
        approach = smooth((.988-phase)/(.325+lag))
        # Let the raised hand coast gently through the apex.
        excursion = release*approach*(1-.065*(1+np.cos(2*np.pi*phase)))
        # The palm must clear the supporting hand even on a short stroke.
        reach = excursion[0]*(1 + variation*.4)
        angles = np.radians(self.swing)*excursion*(1+variation)
        return angles, reach

    def frame(self, clean, f):
        angles, amount = self.motion(f)
        mapping = self.mapping(angles, amount)
        rgba = cv.remap(self.texture, mapping, None, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE)
        a = rgba[:, :, 3]
        bg = cv.blendLinear(self.plate, clean, self.keep[:,:,0], 1-self.keep[:,:,0])
        # Soft cast shadow moves with the hand and diffuses as it lifts.
        small = cv.resize(a, None, fx=.25, fy=.25, interpolation=cv.INTER_AREA)
        shadow = cv.resize(blur(small, 2.4+amount*2), a.shape[::-1])
        shadow = cv.warpAffine(shadow, np.float32([[1,0,5],[0,1,8]]), a.shape[::-1])
        transmission = (1-a)*(1-shadow*self.shadow*(.24-.13*amount))
        return np.clip(rgba[:,:,:3] + bg*transmission[...,None], 0, 255).astype(np.uint8)
